"use client"

import { type Ref } from "react"
import { tankenTokens } from "@/lib/design/tanken"
import { isUsableRouteLine } from "@/lib/coordinates"
import type { UserRoute } from "@/lib/types"

interface RouteComparisonTableProps {
  routes: UserRoute[]
  counts: Record<string, number>
  isLoading?: boolean
  resultRef?: Ref<HTMLElement>
}

const { color, border, radius, cls } = tankenTokens
const updatedAt = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
})

function known(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0
}

// お気に入りや配列順で同点を破らない。公開報告数だけで安全性の順位も付けない。
function compareRoutes(routes: UserRoute[], counts: Record<string, number>, isLoading: boolean) {
  const rows = routes.map(route => {
    const count = counts[route.id]
    const date = new Date(route.updated_at)
    return {
      route,
      count: !isLoading && isUsableRouteLine(route.route_geometry) && Number.isInteger(count) && count >= 0 ? count : null,
      distance: known(route.distance_meters) ? route.distance_meters : null,
      time: known(route.estimated_time_minutes) ? route.estimated_time_minutes : null,
      updated: route.updated_at && Number.isFinite(date.getTime()) ? updatedAt.format(date) : null,
    }
  })
  const numbers = rows.flatMap(row => row.count === null ? [] : [row.count])
  const difference = numbers.length === rows.length ? Math.max(...numbers) - Math.min(...numbers) : null
  const missing = [
    rows.some(row => row.distance === null) && "距離",
    rows.some(row => row.time === null) && "所要時間",
  ].filter(Boolean)
  if (missing.length || difference === null) {
    const reason = [
      missing.length ? `${missing.join("・")}が未取得です。` : "",
      isLoading ? "危険箇所を集計中です。" : difference === null ? "危険箇所の件数がそろっていません。" : "",
    ].join("")
    return { rows, difference, reason, recommendation: null }
  }

  type CompleteRow = (typeof rows)[number] & { distance: number; time: number; count: number }
  const complete = rows.filter((row): row is CompleteRow => row.distance !== null && row.time !== null && row.count !== null)
  const candidates = complete.filter(row => complete.every(other =>
    row === other || (
      row.distance <= other.distance && row.time <= other.time && row.count <= other.count &&
      (row.distance < other.distance || row.time < other.time)
    )
  ))
  const recommendation = candidates.length === 1 ? candidates[0].route.id : null
  return {
    rows, difference, recommendation,
    reason: recommendation
      ? "距離と所要時間がともに最小で、周辺の公開報告も他の道より多くありません。"
      : "距離・所要時間が同じか、条件によって有利な道が変わります。",
  }
}

export function RouteComparisonTable({ routes, counts, isLoading = false, resultRef }: RouteComparisonTableProps) {
  if (routes.length < 2) return null
  const { rows, difference, recommendation, reason } = compareRoutes(routes, counts, isLoading)

  return (
    <section
      ref={resultRef}
      tabIndex={-1}
      aria-label="通学路の比較結果"
      data-testid="route-comparison-table"
      className={`min-w-0 scroll-mt-20 space-y-3 border p-4 [overflow-wrap:anywhere] ${cls.focus}`}
      style={{ borderColor: border.soft, background: color.card, color: color.ink, borderRadius: radius.card }}
    >
      <h3 className="text-lg font-black">通学路を比較する</h3>
      <div role="status" className="space-y-1 rounded-xl px-3 py-2.5 text-sm leading-relaxed"
        style={{ background: recommendation ? color.primarySoft : color.sunSoft }}>
        <p className="font-black">{recommendation ? "移動のしやすさで比較" : "推薦を保留"}</p>
        <p>{reason}</p>
        <p className="font-bold">
          {isLoading ? "危険箇所の差を集計中" : difference === null ? "危険箇所の差は不明" :
            `危険箇所の差は${difference}件${rows.length > 2 ? "（最多と最少の差）" : ""}`}
        </p>
      </div>
      <div className={`grid gap-3 ${rows.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {rows.map(({ route, count, distance, time, updated }) => (
          <div key={route.id} data-testid="route-comparison-card" className="min-w-0 space-y-2 rounded-xl border bg-white p-3" style={{ borderColor: border.soft }}>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h4 className="font-black">{route.name}</h4>
              {recommendation === route.id && (
                <span className="rounded-full px-2 py-1 text-xs font-bold text-white" style={{ background: color.primaryStrong }}>おすすめ</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-bold" style={{ color: color.inkSoft }}>
              {route.is_favorite && <span>よく使う道</span>}
              <span>安全性は要確認</span>
            </div>
            <dl className="grid grid-cols-3 gap-1 rounded-lg px-2 py-2 text-center" style={{ background: color.paper }}>
              {[
                ["距離", distance === null ? "未取得" : `${distance.toLocaleString("ja-JP")}m`],
                ["所要時間", time === null ? "未取得" : `${time}分`],
                ["危険箇所", isLoading ? "集計中" : count === null ? "不明" : `${count}件`],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs" style={{ color: color.inkSoft }}>{label}</dt>
                  <dd className="mt-1 text-sm font-black tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs" style={{ color: color.inkSoft }}>
              ルート更新日時{updated ? <> <time dateTime={route.updated_at}>{updated}</time>（日本時間）</> : "不明"}
            </p>
          </div>
        ))}
      </div>
      <p className="text-xs leading-relaxed" style={{ color: color.inkSoft }}>
        最新の公開報告（最大2,000件）から、表示できる道すじの周囲100mを集計しています。0件でも安全を保証するものではありません。親子で実際の道を確かめてください。
      </p>
    </section>
  )
}
