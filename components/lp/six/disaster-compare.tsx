"use client"

import Image from "next/image"
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { MoveHorizontal } from "lucide-react"
import { trackEvent } from "@/lib/analytics"
import { LP_DISASTER } from "@/lib/lp-experience"
import { ChoiceTabs } from "./choice-tabs"
import { Phrases, atCommas } from "./title"
import { useInView } from "./use-in-view"
import { useReducedMotion } from "./use-reduced-motion"
import s from "./scenes.module.css"

const EDGE = { min: 3, max: 97 } as const
const REST = 44
const SWEEP_MS = 1500
const KEY_STEP = 4
const keep = (value: number) => Math.max(EDGE.min, Math.min(EDGE.max, value))

/** いつもの道と災害のあとを、境目をなぞって比べる */
export function LpDisasterCompare() {
  const [kindKey, setKindKey] = useState<string>(LP_DISASTER.kinds[0].key)
  const [edge, setEdge] = useState<number>(EDGE.max)
  const [seen, setSeen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef(0)
  const touched = useRef(false)
  const inView = useInView(box, 0.5)
  const reduced = useReducedMotion()
  const kind = LP_DISASTER.kinds.find((item) => item.key === kindKey) ?? LP_DISASTER.kinds[0]

  /** 右の端から境目を動かして、変わり方を見せる */
  const sweep = useCallback(() => {
    cancelAnimationFrame(frame.current)
    if (reduced) { setEdge(REST); return }
    const start = performance.now()
    const move = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - start) / SWEEP_MS))
      setEdge(EDGE.max - (1 - Math.pow(1 - progress, 4)) * (EDGE.max - REST))
      if (progress < 1) frame.current = requestAnimationFrame(move)
    }
    frame.current = requestAnimationFrame(move)
  }, [reduced])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  useEffect(() => {
    if (!inView) return
    setSeen(true)
    if (touched.current) return
    touched.current = true
    sweep()
  }, [inView, sweep])

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    cancelAnimationFrame(frame.current)
    touched.current = true
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width > 0) setEdge(keep(((event.clientX - rect.left) / rect.width) * 100))
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const to = { ArrowLeft: edge - KEY_STEP, ArrowDown: edge - KEY_STEP, ArrowRight: edge + KEY_STEP, ArrowUp: edge + KEY_STEP, Home: EDGE.min, End: EDGE.max }[event.key]
    if (to === undefined) return
    event.preventDefault()
    cancelAnimationFrame(frame.current)
    setEdge(keep(to))
  }

  return (
    <section id="disaster" className={s.disaster}>
      <div className={`lp-wrap ${s.row}`}>
        <h2 className="lp-title"><Phrases parts={LP_DISASTER.title} /></h2>
        <ChoiceTabs label="災害を選ぶ" tone="red" options={LP_DISASTER.kinds} value={kind.key} onChange={(key) => { trackEvent("lp_disaster", { kind: key }); touched.current = true; setKindKey(key); sweep() }} />
      </div>
      <div
        ref={box}
        className={s.compare}
        style={{ "--edge": `${edge}%` } as React.CSSProperties}
        onPointerDown={(event) => { event.currentTarget.setPointerCapture?.(event.pointerId); drag(event) }}
        onPointerMove={(event) => { if (event.buttons) drag(event) }}
      >
        <Image src="/images/lp/six/road.webp" width={1536} height={1024} alt="いつもの道" loading="lazy" draggable={false} />
        <div className={s.after}>
          {/* 切り替えた直後に前の災害の写真が残らないように、画面に入ったら3枚とも読んでおく */}
          {LP_DISASTER.kinds.filter((item) => item.key === kind.key || seen).map((item) => (
            <Image key={item.key} src={`/images/lp/six/road-${item.key}.webp`} width={1536} height={1024} alt={item.key === kind.key ? `${item.label}のあとの想像図` : ""} hidden={item.key !== kind.key} loading={seen ? "eager" : "lazy"} draggable={false} />
          ))}
        </div>
        <span className={s.tag} data-side="left">{LP_DISASTER.usual}</span>
        <span className={s.tag} data-side="right">{kind.label}のあと</span>
        <div className={s.divider}>
          <div role="slider" tabIndex={0} aria-label="いつもと災害のあとの境目" aria-valuemin={EDGE.min} aria-valuemax={EDGE.max} aria-valuenow={Math.round(edge)} aria-valuetext={`いつもの道が${Math.round(edge)}パーセント`} onKeyDown={onKeyDown}>
            <MoveHorizontal aria-hidden="true" />
          </div>
        </div>
      </div>
      <div className={s.advice}>
        <div className="lp-wrap">
          <h3 aria-live="polite"><Phrases parts={atCommas(kind.title)} /></h3>
          <div><p>{kind.body}</p><small>{LP_DISASTER.note}</small></div>
        </div>
      </div>
    </section>
  )
}
