"use client"

import { useState } from "react"
import Link from "next/link"
import { isUsableRouteLine } from "@/lib/coordinates"
import { REPORT_PERIODS, REPORT_TYPES, type ReportPeriod, type ReportType } from "@/lib/notifications/report-filters"
import type { UserRoute } from "@/lib/types"
import type { UsePushSubscriptionReturn } from "@/hooks/use-push-subscription"

const periodLabels: Record<ReportPeriod, string> = {
  all: "終日",
  morning: "登校（6〜9時）",
  afternoon: "下校（13〜18時）",
  school: "登下校（6〜9時・13〜18時）",
  daytime: "日中（6〜20時）",
}

const typeLabels: Record<ReportType, string> = {
  traffic: "交通", construction: "工事", crime: "防犯", suspicious: "不審者", disaster: "災害", other: "その他",
}

function toggle<T>(items: T[], value: T) {
  return items.includes(value) ? items.filter(item => item !== value) : [...items, value]
}

export function ReportNotificationFilters({ routes, push }: { routes: UserRoute[]; push: UsePushSubscriptionReturn }) {
  const { preferences, isSavingPreferences, updatePreferences } = push
  const previous = preferences.report_filter
  const [ids, setIds] = useState<string[] | undefined>(previous?.routeIds)
  const [period, setPeriod] = useState<ReportPeriod>(previous?.period ?? "all")
  const [types, setTypes] = useState<ReportType[]>(previous?.types ?? [...REPORT_TYPES])
  const [saved, setSaved] = useState(false)
  const available = routes.filter(route => route.notification_line_available ?? isUsableRouteLine(route.route_geometry))
  const stale = ids?.some(id => !available.some(route => route.id === id))
  const missing = stale ? "通知できない通学路があります。対象を選び直してください。"
    : ids?.length === 0 ? "通学路を選ぶか、すべての通学路に戻してください。"
    : types.length === 0 ? "種類を1つ以上選んでください。" : null

  async function save() {
    if (missing || isSavingPreferences) return
    const ok = await updatePreferences({
      report_filter: { routeIds: ids, period, types: types.length === REPORT_TYPES.length ? undefined : types },
    })
    setSaved(ok === true)
  }

  return (
    <details className="min-w-0 rounded-2xl border border-stone-200 bg-white/75 px-3 text-sm text-stone-800">
      <summary className="cursor-pointer py-3 font-bold">近くの危険報告の通知条件</summary>
      <fieldset disabled={isSavingPreferences} onChange={() => setSaved(false)} className="min-w-0 space-y-4 pb-3">
        <div>
          <p className="font-semibold">対象の通学路</p>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox" checked={ids === undefined} disabled={!available.length && ids === undefined}
              onChange={() => setIds(ids === undefined ? [] : undefined)} className="size-5 shrink-0 accent-emerald-700"
            />
            すべての通学路・対象の学区
          </label>
          {available.map(route => (
            <label className="flex min-h-11 items-center gap-2" key={route.id}>
              <input
                className="size-5 shrink-0 accent-emerald-700" type="checkbox"
                checked={ids?.includes(route.id) ?? false}
                onChange={() => setIds(toggle((ids ?? []).filter(id => available.some(r => r.id === id)), route.id))}
              />
              <span className="min-w-0 [overflow-wrap:anywhere]">{route.name}</span>
            </label>
          ))}
          <p className="text-xs leading-relaxed">
            個別に選ぶと、その道すじの300m以内だけが対象です。学区の通知は含みません。端末にだけ保存した線は選べません。
          </p>
          {!available.length && <Link href="/routes" className="inline-block py-2 font-bold text-emerald-800 underline">通学路を確認する</Link>}
        </div>

        <label className="block font-semibold">
          受け取る時間帯（日本時間）
          <select
            value={period} onChange={event => setPeriod(event.target.value as ReportPeriod)}
            className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border bg-white px-2 text-sm"
          >
            {REPORT_PERIODS.map(value => <option key={value} value={value}>{periodLabels[value]}</option>)}
          </select>
          <span className="mt-1 block text-xs font-normal">配信時刻で判定します。時間外の分は後から届きません。</span>
        </label>

        <fieldset className="min-w-0">
          <legend className="font-semibold">報告の種類</legend>
          <div className="grid grid-cols-2">
            {REPORT_TYPES.map(type => (
              <label key={type} className="flex min-h-11 items-center gap-2">
                <input type="checkbox" checked={types.includes(type)} onChange={() => setTypes(toggle(types, type))} className="size-5 accent-emerald-700" />
                {typeLabels[type]}
              </label>
            ))}
          </div>
        </fieldset>
        <button
          type="button" disabled={!!missing} onClick={save}
          className="min-h-11 w-full rounded-full bg-emerald-800 px-3 font-bold text-white disabled:opacity-50"
        >
          通知条件を保存
        </button>
        <p role="status" className="text-xs">{missing ?? (saved ? "通知条件を保存しました。" : "この条件は危険レポートアラートに適用されます。")}</p>
      </fieldset>
    </details>
  )
}
