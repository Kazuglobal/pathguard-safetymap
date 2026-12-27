"use client"

import { useState } from "react"
import type { useReportComments } from "@/hooks/use-report-comments"
import { FIELD_CHECKS, summarizeFieldChecks, type FieldCheck } from "@/lib/report-field-check"

type Props = Pick<ReturnType<typeof useReportComments>, "comments" | "isLoading" | "isSubmitting" | "error" | "addComment"> & {
  canPost: boolean
  resolved: boolean
}

export function ReportFieldCheck({ comments, isLoading, isSubmitting, error, canPost, resolved, addComment }: Props) {
  const [selection, setSelection] = useState<FieldCheck | null>(null)
  const { status, checkedOn, requestedOn } = summarizeFieldChecks(comments)

  async function post() {
    if (!selection || isSubmitting) return
    const saved = await addComment(FIELD_CHECKS[selection].content, selection)
    if (saved) setSelection(null)
  }

  return (
    <section aria-label="現地の確認状況" className="space-y-2 rounded-2xl border border-stone-200 bg-stone-50 p-3 text-sm text-stone-800">
      <h3 className="font-bold">現地の様子<span className="ml-2 text-xs font-normal">利用者からの情報</span></h3>
      {resolved && <p>この報告の登録状態は「解消済み」です。</p>}
      <div role="status">
        {isLoading ? "確認状況を読み込んでいます…" : error && !comments.length ? "確認状況を取得できません" : (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <strong className="rounded-md bg-amber-100 px-2 py-1 text-amber-950">{status}</strong>
              <span>最終確認日　{checkedOn ?? "記録なし"}</span>
            </p>
            {requestedOn && <p className="mt-1 text-xs font-semibold">再確認を依頼中（{requestedOn}）</p>}
          </>
        )}
      </div>
      <p className="text-xs leading-relaxed">状況は変わります。確かめるために危険な場所へ行かないでください。</p>
      {canPost && !isLoading && (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="確認内容を選択">
            {(Object.keys(FIELD_CHECKS) as FieldCheck[]).map((kind) => (
              <button
                key={kind}
                type="button"
                disabled={isSubmitting || (kind === "request" && !!requestedOn)}
                aria-pressed={selection === kind}
                onClick={() => setSelection(selection === kind ? null : kind)}
                className="min-h-11 rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold aria-pressed:border-emerald-700 aria-pressed:bg-emerald-50 disabled:opacity-50"
              >
                {FIELD_CHECKS[kind].label}
              </button>
            ))}
          </div>
          {selection && (
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-white p-3">
              <p>{FIELD_CHECKS[selection].content}</p>
              <p className="text-xs">この内容と表示名がコメントとして公開されます。報告の公開状態は変わりません。</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="min-h-11 rounded-full bg-emerald-800 px-4 font-bold text-white" disabled={isSubmitting} onClick={post}>
                  {isSubmitting ? "投稿中…" : "この内容で投稿"}
                </button>
                <button type="button" className="min-h-11 px-2" disabled={isSubmitting} onClick={() => setSelection(null)}>やめる</button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
