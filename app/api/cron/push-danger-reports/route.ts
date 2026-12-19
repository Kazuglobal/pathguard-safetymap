import { NextRequest, NextResponse } from 'next/server'
import { getServiceActor } from '@/lib/auth/service-actor'
import { listPendingDangerReportIds } from '@/lib/db/repos/push.repo'
import { dispatchDangerReportNotification } from '@/lib/push-notifications/notify-danger-report'
import { verifyCronSecret } from '@/lib/cron-auth'

// Cron: まだ通知していない報告のうち、24時間以内に承認されたものへプッシュ通知を送る安全網。
// 運営(人)の承認はここで送る(審査に時間がかかっても取りこぼさない)。24時間より前の承認は
// 一斉に送らない(古い報告がまとめて届かないように)。
// wrangler.jsonc の Cron Trigger で */15 * * * * (15分毎) に設定
// (route.ts は Next.js が決めた名前しか export できないので、定数は export しない)
const PENDING_NOTIFICATION_WINDOW_MS = 24 * 60 * 60 * 1000

export const runtime = 'nodejs'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const authError = verifyCronSecret(req)
  if (authError) return authError

  const since = new Date(Date.now() - PENDING_NOTIFICATION_WINDOW_MS).toISOString()
  const reports = await listPendingDangerReportIds(getServiceActor(), since)

  if (!reports || reports.length === 0) {
    return NextResponse.json({ processed: 0, notified: 0, failed: 0, skipped: 0 })
  }

  // The pending D1 rows are the durable queue. Only claim work as slots open.
  const results = []
  for (let i = 0; i < reports.length; i += 4) {
    results.push(...await Promise.allSettled(reports.slice(i, i + 4).map(async (report) => {
      const dispatched = await dispatchDangerReportNotification({ reportId: report.id })
      if (dispatched.status !== 'notified') {
        return { notified: 0, skipped: 1 }
      }
      return { notified: dispatched.notified, skipped: 0 }
    })))
  }

  const totalNotified = results.reduce((sum, result) => {
    return sum + (result.status === 'fulfilled' ? result.value.notified : 0)
  }, 0)
  const skipped = results.reduce((sum, result) => {
    return sum + (result.status === 'fulfilled' ? result.value.skipped : 0)
  }, 0)

  const failed = results.filter((r) => r.status === 'rejected').length
  if (failed > 0) {
    console.error(`[cron/push-danger-reports] ${failed} reports failed to notify`)
  }

  return NextResponse.json({
    processed: reports.length,
    notified: totalNotified,
    failed,
    skipped,
  })
}
