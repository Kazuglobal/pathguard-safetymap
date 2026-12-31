"use client"

// =============================================
// きけんハンター こたえあわせ(遊んだあと)。たんけん(危険)と あんぜん さがし(安全の工夫)で共通。
//  写真の上に番号つきで全部見せ(全体)→ 1 つずつ スポットライト+ズームで確かめる。
//  見つけた/見のがした も写真で分かる。危険は おうちの人むけ スイッチで くわしい説明。
//  遊ぶ前には出さない(答えが先に分かってしまうため)。
// =============================================

import { useEffect, useRef, useState, type RefObject } from "react"
import { Eye } from "lucide-react"

import { countReveal, type RevealItem } from "@/lib/hunter/reveal"
import type { HunterAccidentSummary } from "@/lib/hunter/types"

import { RubyText } from "../ruby-text"
import { BottomBar, PaperPanel, PrimaryCTA, SpeechBubble, tokens } from "../theme"
import { ParentDisclaimer, ParentToggle } from "./parent-notes"
import { RevealCard } from "./reveal-card"
import { RevealPhoto, type Recall } from "./reveal-photo"
import { REVEAL_COPY, STATUS_STYLE, type RevealVariant } from "./reveal-status"

const C = tokens.color

export interface AnswerRevealScreenProps {
  imageUrl: string
  /** buildRevealItems(危険)/ buildSafeRevealItems(安全の工夫)で作った並び。 */
  items: readonly RevealItem[]
  variant?: RevealVariant
  accident: HunterAccidentSummary | null
  /** 下のボタンのことば(遊んだ直後=「けっかを みる」/ 結果から開いた=「けっかに もどる」)。 */
  doneLabel: string
  onDone: () => void
}

export function AnswerRevealScreen(props: AnswerRevealScreenProps) {
  const { imageUrl, items, variant = "danger", accident, doneLabel, onDone } = props
  const copy = REVEAL_COPY[variant]
  const counts = countReveal(items)
  const [selected, setSelected] = useState<number | null>(null)
  const [attempt, setAttempt] = useState<Recall | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [parentMode, setParentMode] = useState(false)
  const cardHeadingRef = useRef<HTMLHeadingElement>(null)
  const overviewHeadingRef = useRef<HTMLHeadingElement>(null)
  // 押したボタンが消える(1ばんから みる / ぜんたいを みる)ので、移った先の見出しへフォーカスを移す
  const userMoved = useRef(false)

  const go = (next: number) => {
    if (!items.length) return
    userMoved.current = true
    setAttempt(null)
    setSelected(Math.max(0, Math.min(items.length - 1, next)))
  }
  const showOverview = () => {
    userMoved.current = true
    setAttempt(null)
    setSelected(null)
  }

  // 遊びの画面から来たとき、押したボタンは消えているので全体の見出しへフォーカスを移す
  useEffect(() => {
    overviewHeadingRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    if (!userMoved.current) return
    const target = selected === null ? overviewHeadingRef.current : cardHeadingRef.current
    target?.focus({ preventScroll: true })
    // 長い説明を読んだあとも、めくった先の写真が見えるようにする。
    frame.current?.scrollIntoView?.({ block: "nearest" })
  }, [selected])

  return (
    <div className="mx-auto flex w-full max-w-2xl min-h-full flex-col px-4 pt-1">
      <div className="flex flex-1 flex-col gap-3">
        {selected === null ? (
          <SpeechBubble mood={!items.length ? "think" : counts.missed === 0 ? "wow" : "cheer"}>
            {items.length ? "しゃしんの ばんごうを おして、いっしょに たしかめよう！" : "いまは しるしが ないよ。おとなと いっしょに みなおそう。"}
          </SpeechBubble>
        ) : null}

        <div ref={frame}>
          <RevealPhoto imageUrl={imageUrl} items={items} selected={selected} onSelect={go} attempt={attempt} setAttempt={setAttempt} />
        </div>

        {selected === null || !items[selected] ? (
          <>
            <Legend counts={counts} />
            {items.length ? (
              <Overview text={copy.overview(items.length)} onStart={() => go(0)} headingRef={overviewHeadingRef} />
            ) : (
              <h3 ref={overviewHeadingRef} tabIndex={-1} className="text-sm font-black outline-none" style={{ color: C.ink }}>
                きけんが ない という いみでは ないよ。
              </h3>
            )}
          </>
        ) : (
          <>
            <RevealCard
              item={items[selected]}
              index={selected}
              total={items.length}
              onPrev={() => go(selected - 1)}
              onNext={() => go(selected + 1)}
              parentMode={parentMode}
              accident={accident}
              headingRef={cardHeadingRef}
              variant={variant}
            />
            <button
              type="button"
              onClick={showOverview}
              className={`mx-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-[13.5px] font-black ${tokens.cls.focus}`}
              style={{ color: C.primaryStrong }}
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              ぜんたいを みる
            </button>
          </>
        )}

        {copy.parentMode && items.length > 0 ? (
          <div className="space-y-2">
            <ParentToggle on={parentMode} onChange={setParentMode} />
            {parentMode && selected === null && <p className="text-sm font-bold">番号を選ぶと、写真の根拠を確認できます。</p>}
            {parentMode && <ParentDisclaimer />}
          </div>
        ) : null}
      </div>

      <BottomBar className="-mx-4 px-4">
        <PrimaryCTA variant="sun" onClick={onDone}>
          {doneLabel}
        </PrimaryCTA>
      </BottomBar>
    </div>
  )
}

function Legend({ counts }: { counts: ReturnType<typeof countReveal> }) {
  const entries = [
    { key: "understood" as const, n: counts.understood },
    { key: "found" as const, n: counts.found },
    { key: "missed" as const, n: counts.missed },
  ].filter((e) => e.n > 0)
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="こたえあわせの まとめ">
      {entries.map(({ key, n }) => (
        <li
          key={key}
          className="rounded-full px-2.5 py-1 text-[12px] font-black"
          style={{
            background: STATUS_STYLE[key].bg,
            color: STATUS_STYLE[key].fg,
            border: `2px solid ${key === "understood" ? STATUS_STYLE[key].bg : STATUS_STYLE[key].border}`,
          }}
        >
          {STATUS_STYLE[key].label} {n}
        </li>
      ))}
    </ul>
  )
}

function Overview({
  text,
  onStart,
  headingRef,
}: {
  text: string
  onStart: () => void
  headingRef: RefObject<HTMLHeadingElement | null>
}) {
  return (
    <PaperPanel tone="sun" className="px-4 py-4">
      <h3 ref={headingRef} tabIndex={-1} className="text-[15px] font-black leading-relaxed outline-none" style={{ color: C.ink }}>
        <RubyText text={text} />
      </h3>
      <p className="mt-1 text-[13px] font-bold leading-relaxed" style={{ color: C.inkSoft }}>
        <RubyText text="しるしは ヒントだよ。ほかにも きけんが あるかも。" />
      </p>
      <div className="mt-3">
        <PrimaryCTA size="md" variant="green" onClick={onStart}>
          1ばんから みる
        </PrimaryCTA>
      </div>
    </PaperPanel>
  )
}
