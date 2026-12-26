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
import { comparisonRange, planAlerts, type ComparableAlert, type StoredAlert } from '@/lib/local-alert-dedupe'
import { associateLocalAlertDistricts } from '@/lib/local-alert-district-association'
import { shouldNotifyAlert } from '@/lib/push-notifications/notify-local-alert'

export const runtime = 'nodejs'
export const maxDuration = 300

const summaryOf = ({ prefecture, city, occurred_at, description }: ComparableAlert) => ({ prefecture, city, occurred_at, description })

/** 別の事案でも、県・市区町村・時刻が同じだと、表の決まり(uq_local_alert_location_time)で1件しか保存できない。保存できないものを選ぶ */
function unsavable(fresh: readonly ComparableAlert[], stored: readonly ComparableAlert[]): ComparableAlert[] {
  const spotOf = ({ prefecture, city, occurred_at }: ComparableAlert) => JSON.stringify([prefecture, city, occurred_at])
  // 市区町村が空の行は、表の決まりにかからない
  const spots = fresh.filter(({ city }) => city).map((alert) => ({ alert, spot: spotOf(alert) }))
  const saved = new Set(stored.map(spotOf))
  return spots.filter(({ spot }, index) => saved.has(spot) || spots.findIndex((other) => other.spot === spot) < index).map(({ alert }) => alert)
}

export async function GET(req: NextRequest) {
  const authError = verifyCronSecret(req)
  if (authError) return authError

  const alerts = await fetchLocalAlertsFromGemini()

  if (alerts.length === 0) {
    return NextResponse.json({ fetched: 0, inserted: 0, skipped: 0 })
  }

  const actor = getServiceActor()
  const collectedAt = new Date().toISOString()
  const incoming = alerts.map((alert) => ({
    prefecture: alert.prefecture!,
    city: alert.city,
    category: alert.category!,
    description: alert.description!,
    source_url: alert.source_url ?? null,
    occurred_at: alert.occurred_at!,
    created_at: collectedAt,
  }))
  const stored = await listLocalAlertsBetween(actor, comparisonRange(incoming))
  const plan = planAlerts(incoming, stored, shouldNotifyAlert)
  // まちがってまとめていないかと、書き足す前の内容を、あとから確かめられるように残す
  for (const { kept, alert } of plan.duplicates) {
    console.info('[local-alert-fetcher] duplicate', { kept: summaryOf(kept), dropped: summaryOf(alert) })
  }

  const data = await insertLocalAlerts(actor, plan.fresh)
  const inserted = data.length
  if (inserted < plan.fresh.length) {
    console.warn('[local-alert-fetcher] not saved: same place and time as another alert', {
      count: plan.fresh.length - inserted,
      alerts: unsavable(plan.fresh, stored).map(summaryOf),
    })
  }
  const completed: StoredAlert[] = []
  for (const alert of plan.completions) {
    try {
      if (await completeLocalAlert(actor, alert.id, alert)) completed.push(alert)
    } catch (error) {
      // 新しい事案はもう保存した。書き足しの失敗で、その後の学区との結びつけまで止めない
      console.error('[local-alert-fetcher] completion failed', alert.id, error)
    }
  }

  // 学区との結びつけは、やり直しに失敗すると前の結果を消す。書き足した事案は、出典がなくて場所を確かめられなかったものだけやり直す
  const unlocated = new Set(stored.filter((alert) => !alert.source_url).map((alert) => alert.id))
  const association = await associateLocalAlertDistricts([...data, ...completed.filter((alert) => unlocated.has(alert.id))].map((row) => row.id))

  return NextResponse.json({
    fetched: alerts.length,
    inserted,
    skipped: alerts.length - inserted,
    completed: completed.length,
    association,
  })
}
