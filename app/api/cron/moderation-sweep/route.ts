import { type NextRequest, NextResponse } from 'next/server'

import { reserveModerationBudget } from '@/lib/upstash-rate-limiter'
import { moderationImageKeys } from '@/lib/danger-report-moderation-images'
import { verifyCronSecret } from '@/lib/cron-auth'
import {
  MAX_DANGER_MODERATION_FALLBACKS,
  getDangerModerationFallbackCount,
  getDangerModerationMode,
  listReportsForModerationSweep,
  markDangerReportModerationFailed,
  moderateDangerReportRecord,
} from '@/lib/danger-report-moderation-d1'
import { hasModerationSweepTimeRemaining } from '@/lib/danger-report-moderation-sweep'
import { isDangerReportNotificationReady } from '@/lib/db/repos/push.repo'
import { sendOperatorAlert } from '@/lib/email/operator-mail'
import { queueDangerReportNotification } from '@/lib/push-notifications/notify-danger-report'

export const runtime = 'nodejs'
export const maxDuration = 300

const SWEEP_LIMIT = 10
const MIN_REPORT_AGE_MS = 2 * 60 * 1000

export async function GET(request: NextRequest) {
  const authError = verifyCronSecret(request)
  if (authError) return authError
  const mode = getDangerModerationMode()
  if (mode === 'off') {
    return NextResponse.json({ mode, processed: 0, updated: 0, shadow: 0, conflict: 0, retry: 0, exhausted: 0, failed: 0, deferred: 0 })
  }

  const sweepStartedAt = Date.now()
  const cutoff = new Date(Date.now() - MIN_REPORT_AGE_MS).toISOString()
  const reports = await listReportsForModerationSweep(cutoff, mode, SWEEP_LIMIT)
  let updated = 0
  let shadow = 0
  let conflict = 0
  let retry = 0
  let exhausted = 0
  let failed = 0
  let processed = 0
  let deferred = 0
  const exhaustedReportIds: string[] = []
  const failedReportIds: string[] = []

  for (const report of reports) {
    if (!hasModerationSweepTimeRemaining(sweepStartedAt)) {
      deferred = reports.length - processed
      break
    }
    processed += 1
    try {
      if (mode === 'live') {
        const fallbackCount = await getDangerModerationFallbackCount(report.id)
        if (fallbackCount >= MAX_DANGER_MODERATION_FALLBACKS) {
          const failedReport = await markDangerReportModerationFailed(report.id, new Date())
          if (failedReport) {
            exhausted += 1
            exhaustedReportIds.push(report.id)
          } else {
            conflict += 1
          }
          continue
        }
      }
      const images = moderationImageKeys({ ...report, processedImageKeys: report.processedImageKeys ?? [] })
      const budget = await reserveModerationBudget(1 + images.length)
      if (!budget.success) {
        processed -= 1
        deferred = reports.length - processed
        break
      }
      const result = await moderateDangerReportRecord(report, mode)
      if (result.outcome === 'updated') {
        updated += 1
        if (isDangerReportNotificationReady(result.report)) {
          queueDangerReportNotification({ reportId: result.report.id })
        }
      }
      if (result.outcome === 'shadow') shadow += 1
      if (result.outcome === 'conflict') conflict += 1
      if (result.outcome === 'retry') retry += 1
    } catch (error) {
      failed += 1
      failedReportIds.push(report.id)
      console.error('[cron/moderation-sweep] report failed:', report.id, error instanceof Error ? error.message : 'unknown')
    }
  }

  if (exhausted > 0 || failed > 0) {
    const alertResult = await sendOperatorAlert({
      category: 'moderation-sweep',
      title: `AIモデレーション異常 (失敗: ${failed}件 / 上限到達: ${exhausted}件)`,
      severity: failed > 0 ? 'error' : 'warning',
      details: {
        mode,
        processed,
        updated,
        retry,
        exhausted,
        failed,
        deferred,
        exhaustedReportIds: exhaustedReportIds.length > 0 ? exhaustedReportIds.join(', ') : '(なし)',
        failedReportIds: failedReportIds.length > 0 ? failedReportIds.join(', ') : '(なし)',
      },
    })
    if (alertResult.status === 'failed') {
      console.error('[cron/moderation-sweep] operator alert failed:', alertResult.error)
    }
  }

  return NextResponse.json({
    mode,
    processed,
    updated,
    shadow,
    conflict,
    retry,
    exhausted,
    failed,
    deferred,
  })
}
