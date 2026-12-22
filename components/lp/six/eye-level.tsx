"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { ArrowDown, ArrowRight } from "lucide-react"
import { LP_EYE, LP_EYE_ACTIONS } from "@/lib/lp-experience"
import { LP_HERO } from "@/lib/lp-content"
import { ADULT_EYE_CM } from "@/lib/lp-eye-level"
import { HoldButton } from "./hold-button"
import { Phrases } from "./title"
import { useEyeLevel } from "./use-eye-level"
import { useReducedMotion } from "./use-reduced-motion"
import s from "./eye-level.module.css"

const IMAGES = "/images/lp/six"

/** 最初の体験: 押したまましゃがむと、大人の目には見えていた車が生け垣に隠れて消える */
export function LpEyeLevel() {
  const reduced = useReducedMotion()
  const { step, refs, filmRef, onFilmError, choose, finish, hold } = useEyeLevel(reduced)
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
      <div ref={refs.scene} className={s.scene}>
        <img ref={refs.road} src={`${IMAGES}/road.webp`} alt="桜の咲く住宅街の交差点。生け垣の向こうを赤い車が通る" fetchPriority="high" draggable={false} />
        <div ref={refs.shadow} className={s.shadow} />
        <img ref={refs.car} src={`${IMAGES}/car.webp`} alt="" draggable={false} />
        <img ref={refs.hedge} src={`${IMAGES}/hedge.webp`} alt="" fetchPriority="high" draggable={false} />
      </div>
      {/* eslint-enable @next/next/no-img-element */}
      {(["crouch", "out", "peek"] as const).map((name) => (
        <video key={name} ref={filmRef(name)} data-film={name} data-on="false" muted playsInline preload="auto" aria-hidden="true" tabIndex={-1} onError={() => onFilmError(name)} />
      ))}
      <div ref={refs.edge} className={s.edge} />
      <div className={s.shade} />

      <div ref={refs.meter} className={s.meter} aria-hidden="true">
        <div className={s.bar}>
          <span className={s.dot} />
          <span className={s.now}>目の高さ<b ref={refs.meterValue}>{ADULT_EYE_CM}</b>cm(目安)</span>
        </div>
      </div>

      {words && (
        <div key={step} ref={wordsRef} tabIndex={-1} className={s.words}>
          {step === "adult" && <p className={s.eyebrow}>{LP_HERO.eyebrow}</p>}
          <h1><Phrases parts={words.title} breakAfter={step === "adult" ? 0 : undefined} /></h1>
          <p>{words.body}</p>
          <div className={s.actions}>
            {step === "adult" && <HoldButton {...LP_EYE_ACTIONS.crouch} icon={<ArrowDown aria-hidden="true" />} ringRef={refs.ring} onHold={hold} onSkip={finish} pressOnly={reduced} />}
            {step === "stop" && <HoldButton {...LP_EYE_ACTIONS.peek} icon={<ArrowRight aria-hidden="true" />} ringRef={refs.ring} onHold={hold} onSkip={finish} pressOnly={reduced} />}
            {step === "child" && <>
              <button type="button" className="lp-btn lp-btn-light" onClick={() => choose("walk")}>{LP_EYE_ACTIONS.walk}</button>
              <button type="button" className="lp-btn" onClick={() => choose("stop")}>{LP_EYE_ACTIONS.stop}</button>
            </>}
            {step === "walk" && <button type="button" className="lp-btn" onClick={() => choose("stop")}>{LP_EYE_ACTIONS.back}</button>}
            {step === "seen" && <>
              <a href="#view" className="lp-btn">{LP_EYE_ACTIONS.next}</a>
              <button type="button" className={s.again} onClick={() => choose("adult")}>{LP_EYE_ACTIONS.again}</button>
            </>}
          </div>
        </div>
      )}
      <Link href="#features" className={s.skip}>{LP_EYE_ACTIONS.skip}</Link>
    </section>
  )
}
