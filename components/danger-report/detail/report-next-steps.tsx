"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { Bookmark } from "lucide-react"
import { useReportInteractions } from "@/hooks/use-report-interactions"
import { createARLearningContent, type LearningReport } from "@/lib/ar-learning-tour"
import { findReportDetours } from "@/lib/geo/report-detours"
import { resolveAlertRadius, SUSPICIOUS_DANGER_TYPE } from "@/lib/suspicious-alert"
import type { DangerReport, UserRoute } from "@/lib/types"

interface Props {
  report: LearningReport & Pick<DangerReport, "id" | "latitude" | "longitude" | "alert_radius_m">
  routes?: UserRoute[]
  selectedRoute?: UserRoute | null
  onSelectRoute?: (id: string) => void
  onOpenComments?: () => void
  showSave?: boolean
}

function ReportSave({ reportId }: { reportId: string }) {
  const { saved, isLoading, toggleSave } = useReportInteractions(reportId)
  const [saving, setSaving] = useState(false)
  return (
    <button
      type="button"
      disabled={saving || isLoading}
      aria-pressed={saved}
      className="inline-flex min-h-11 items-center gap-1 rounded-full border border-emerald-700 bg-white px-3 font-bold text-emerald-900"
      onClick={async () => {
        setSaving(true)
        try { await toggleSave() } finally { setSaving(false) }
      }}
    >
      <Bookmark aria-hidden size={16} fill={saved ? "currentColor" : "none"} />
      {saved ? "保存済み" : "保存"}
    </button>
  )
}

export function ReportNextSteps({ report, routes, selectedRoute, onSelectRoute, onOpenComments, showSave }: Props) {
  const [expanded, setExpanded] = useState(false)
  const content = createARLearningContent(report)
  const radius = report.danger_type === SUSPICIOUS_DANGER_TYPE ? resolveAlertRadius(report.alert_radius_m) : 100
  const detours = useMemo(
    () => expanded && routes && selectedRoute ? findReportDetours(report, selectedRoute, routes, radius) : [],
    [expanded, report, routes, selectedRoute, radius]
  )

  return (
    <section aria-label="注意点と親子点検" className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3 text-sm leading-relaxed text-stone-800 [overflow-wrap:anywhere]">
      <h3 className="font-bold text-emerald-950">ここでの注意点</h3>
      <p>{content.summary}</p>
      <details className="rounded-xl bg-white px-3">
        <summary className="min-h-11 cursor-pointer py-3 font-bold text-emerald-900">親子で点検する</summary>
        <div className="pb-3">
          <p className="text-xs">安全な場所で一緒に話し合いましょう。チェックはこの画面を閉じるまで有効です。</p>
          {content.checkpoints.map((point, i) => (
            <label key={i} className="flex min-h-11 items-center gap-2 py-1.5">
              <input type="checkbox" className="size-5 shrink-0 accent-emerald-700" />
              {point}
            </label>
          ))}
          <Link href="/lp/school-route-safety#checklist" className="flex min-h-11 items-center font-bold text-emerald-800 underline underline-offset-4">
            印刷できる親子の点検シートを開く
          </Link>
          <Link href="/safety-quest/adventure" className="flex min-h-11 items-center font-bold text-emerald-800 underline underline-offset-4">
            写真なしで危険予測ゲームをする
          </Link>
        </div>
      </details>
      <details className="rounded-xl bg-white px-3" onToggle={(event) => setExpanded(event.currentTarget.open)}>
        <summary className="min-h-11 cursor-pointer py-3 font-bold text-emerald-900">迂回候補を調べる</summary>
        <div className="space-y-2 pb-3">
          {selectedRoute && onSelectRoute ? (
            <>
              <p>「{selectedRoute.name}」の代わりに、この地点から約{radius}m以内を通らない登録済みの道を探します。</p>
              {detours.length ? detours.map((route) => (
                <button
                  type="button"
                  className="block min-h-11 w-full rounded-xl border border-emerald-600 px-3 py-2 text-left font-bold text-emerald-900"
                  key={route.id}
                  onClick={() => onSelectRoute(route.id)}
                >
                  「{route.name}」を地図で見る
                </button>
              )) : <p>この条件で示せる候補はありません。</p>}
              <p className="text-xs">同じお子さまの登録で始点・終点がそれぞれ200m以内の道を比較します。保存した線の範囲だけの判定です。省略された区間や他の危険箇所を保護者と確認してください。</p>
            </>
          ) : <p>地図で通学路を選んでから、この地点を開くと、登録済みの道から候補を探せます。</p>}
          <Link className="inline-flex min-h-11 items-center font-bold text-emerald-800 underline underline-offset-4" href="/routes">
            通学路を登録・比較する
          </Link>
        </div>
      </details>
      {(onOpenComments || showSave) && (
        <div className="flex flex-wrap items-center gap-3">
          {showSave && <ReportSave reportId={report.id} />}
          {onOpenComments && (
            <button type="button" onClick={onOpenComments} className="min-h-11 font-semibold text-emerald-800 underline underline-offset-4">
              最終確認日・再確認・コメントへ
            </button>
          )}
        </div>
      )}
    </section>
  )
}
