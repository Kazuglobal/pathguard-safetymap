/**
 * Cron: 地域安全アラートの自動収集
 *
 * wrangler.jsonc の Cron Trigger で 0 *\/3 * * * (3時間毎) に設定。
 * Gemini + Google Search Grounding で最新の声かけ・不審者情報を収集し
 * local_safety_alerts テーブルに保存する。
 *
 * 過去24時間を3時間ごとに集めるので、同じ事案が何度も届く。保存した行はそのまま全員への通知になるため、
 * 保存済みの事案と見比べて、新しい事案だけを足す(lib/local-alert-dedupe.ts)。
 */

import { NextRequest, NextResponse } from 'next/server'
import { verifyCronSecret } from '@/lib/cron-auth'
import { fetchLocalAlertsFromGemini } from '@/lib/local-alert-fetcher'
import { getServiceActor } from '@/lib/auth/service-actor'
import { completeLocalAlert, insertLocalAlerts, listLocalAlertsBetween } from '@/lib/db/repos/push.repo'
import { comparisonRange, planAlerts, type StoredAlert } from '@/lib/local-alert-dedupe'
import { associateLocalAlertDistricts } from '@/lib/local-alert-district-association'
import { shouldNotifyAlert } from '@/lib/push-notifications/notify-local-alert'

export const runtime = 'nodejs'
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const authError = verifyCronSecret(req)
  if (authError) return authError

  const alerts = await fetchLocalAlertsFromGemini()

  if (alerts.length === 0) {
    return NextResponse.json({ fetched: 0, inserted: 0, skipped: 0 })
  }

  const actor = getServiceActor()
  const incoming = alerts.map((alert) => ({
    prefecture: alert.prefecture!,
    city: alert.city,
    category: alert.category!,
    description: alert.description!,
    source_url: alert.source_url ?? null,
    occurred_at: alert.occurred_at!,
  }))
  const stored = await listLocalAlertsBetween(actor, comparisonRange(incoming))
  const plan = planAlerts(incoming, stored, shouldNotifyAlert)
  for (const { of, alert } of plan.duplicates) {
    console.info('[local-alert-fetcher] duplicate', { of, prefecture: alert.prefecture, city: alert.city, occurred_at: alert.occurred_at, description: alert.description })
  }

  const data = await insertLocalAlerts(actor, plan.fresh)
  const completed: StoredAlert[] = []
  for (const alert of plan.completions) {
    if (await completeLocalAlert(actor, alert.id, alert)) completed.push(alert)
  }

  // 学区との結びつけは、やり直しに失敗すると前の結果を消す。書き足した事案は、これまで場所を確かめられなかったものだけやり直す
  const unlocated = new Set(stored.filter((alert) => !alert.city || !alert.source_url).map((alert) => alert.id))
  const inserted = data.length
  const association = await associateLocalAlertDistricts([...data, ...completed.filter((alert) => unlocated.has(alert.id))].map((row) => row.id))

  return NextResponse.json({
    fetched: alerts.length,
    inserted,
    skipped: alerts.length - inserted,
    completed: completed.length,
    association,
  })
}
