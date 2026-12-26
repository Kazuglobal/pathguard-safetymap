"use client"

import { useEffect, useRef, type CSSProperties } from "react"
import Link from "next/link"
import { ArrowDown, ArrowRight } from "lucide-react"
import { LP_EYE, LP_EYE_ACTIONS } from "@/lib/lp-experience"
import { LP_HERO } from "@/lib/lp-content"
import { ADULT_EYE_CM, ADULT_VIEW, CAR_WAIT_X, CAR_WIDTH_RATIO, HEDGE_WIDTH_RATIO, eyeLayout } from "@/lib/lp-eye-level"
import { FILMS } from "./film-deck"
import { HoldButton } from "./hold-button"
import { LayerPhoto } from "./layer-photo"
import { Phrases } from "./title"
import { useEyeLevel } from "./use-eye-level"
import { useReducedMotion } from "./use-reduced-motion"
import s from "./eye-level.module.css"

const IMAGES = "/images/lp/six"

// 端末の実寸を取得する前にも1コマ目を描く。動画と同じ縦横比の枠を
// coverで拡大した時の幅と、枠の中心から写真の左上までの距離をCSSに渡す。
function firstFrame(w: number, h: number) {
  const { width, height, offsetX, offsetY } = eyeLayout(w, h)
  return {
    width: `max(${100 * width / w}cqw, ${100 * width / h}cqh)`,
    position: `translate(${100 * (offsetX - w / 2) / width}%, ${100 * (offsetY - h / 2) / height}%)`,
  }
}

const wide = firstFrame(16, 9)
const tall = firstFrame(9, 16)
const frameStyle = {
  "--wide-width": wide.width, "--wide-origin": wide.position,
  "--tall-width": tall.width, "--tall-origin": tall.position,
  "--hedge-width": `${100 * HEDGE_WIDTH_RATIO}%`,
  "--hedge-left": `${100 * (ADULT_VIEW.hedgeRight - HEDGE_WIDTH_RATIO)}%`,
  "--hedge-top": `${100 * ADULT_VIEW.hedgeTop}%`,
  "--car-width": `${100 * CAR_WIDTH_RATIO}%`,
  "--car-left": `${100 * CAR_WAIT_X}%`,
  "--ground": `${100 * ADULT_VIEW.ground}%`,
} as CSSProperties

/** 最初の体験: 押したまましゃがむと、大人の目には見えていた車が生け垣に隠れて消える */
export function LpEyeLevel() {
  const reduced = useReducedMotion()
  const { step, refs, filmRefs, choose, advance, hold } = useEyeLevel(reduced)
  const words = step === "going" ? null : LP_EYE[step]
  const wordsRef = useRef<HTMLDivElement>(null)
  const previousStep = useRef(step)

  // 場面が変わると押したボタンが消えるので、新しい場面の文へフォーカスを移す(読み上げとキーボードの人が迷わないように)
  useEffect(() => {
    if (previousStep.current === step) return
    previousStep.current = step
    wordsRef.current?.focus({ preventScroll: true })
  }, [step])

  return (
    <section ref={refs.stage} className={s.stage} data-step={step} aria-label="6歳の目の高さで通学路を見る体験">
      {/* 最適化を通さない写真(next.config.mjs の images.unoptimized)。位置と大きさは use-eye-level.ts が決める */}
      {/* eslint-disable @next/next/no-img-element */}
      <div ref={refs.scene} className={s.scene} style={frameStyle}>
        <img ref={refs.road} src={`${IMAGES}/road.webp`} alt="桜の咲く住宅街の交差点。生け垣の向こうを赤い車が通る" fetchPriority="high" draggable={false} />
        <div ref={refs.shadow} className={s.shadow} />
        <LayerPhoto name="car" imgRef={refs.car} className={s.car} />
        <LayerPhoto name="hedge" imgRef={refs.hedge} className={s.hedge} fetchPriority="high" />
      </div>
      {/* eslint-enable @next/next/no-img-element */}
      {FILMS.map((name) => (
        <video key={name} ref={filmRefs[name]} data-film={name} data-on="false" muted playsInline preload="auto" aria-hidden="true" tabIndex={-1} />
      ))}
      <div ref={refs.edge} className={s.edge} />
      <div className={s.shade} />

      <div ref={refs.meter} className={s.meter} aria-hidden="true">
        <div className={s.bar}>
          <span className={s.mark}>大人</span>
          <span className={s.mark}>6歳</span>
          <span className={s.now}>目の高さ<b ref={refs.meterValue}>{ADULT_EYE_CM}</b>cm(目安)</span>
        </div>
      </div>

      {words && (
        <div key={step} ref={wordsRef} tabIndex={-1} className={s.words}>
          {step === "adult" && <p className={s.eyebrow}>{LP_HERO.eyebrow}</p>}
          <h1><Phrases parts={words.title} breakAfter={step === "adult" ? 0 : undefined} /></h1>
          <p>{words.body}</p>
          <div className={s.actions}>
            {step === "adult" && <HoldButton {...LP_EYE_ACTIONS.crouch} icon={<ArrowDown aria-hidden="true" />} ringRef={refs.ring} onHold={hold} onSkip={advance} pressOnly={reduced} />}
            {step === "stop" && <HoldButton {...LP_EYE_ACTIONS.peek} icon={<ArrowRight aria-hidden="true" />} ringRef={refs.ring} onHold={hold} onSkip={advance} pressOnly={reduced} />}
            {step === "child" && <>
              <button type="button" className="lp-btn lp-btn-light" onClick={() => choose("walk")}>{LP_EYE_ACTIONS.walk}</button>
              <button type="button" className="lp-btn" onClick={() => choose("stop")}>{LP_EYE_ACTIONS.stop}</button>
            </>}
            {step === "walk" && <button type="button" className="lp-btn" onClick={() => choose("stop")}>{LP_EYE_ACTIONS.back}</button>}
            {step === "seen" && <>
              <a href="#kid" className="lp-btn">{LP_EYE_ACTIONS.next}</a>
              <button type="button" className={s.again} onClick={() => choose("adult")}>{LP_EYE_ACTIONS.again}</button>
            </>}
          </div>
        </div>
      )}
      <Link href="#features" className={s.skip}>{LP_EYE_ACTIONS.skip}</Link>
    </section>
  )
}
