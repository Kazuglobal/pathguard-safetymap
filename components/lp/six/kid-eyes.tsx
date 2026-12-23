"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { trackEvent } from "@/lib/analytics"
import { LP_SIGNUP } from "@/lib/lp-content"
import { CAR_WIDTH_RATIO, HEDGE_WIDTH_RATIO, SHADOW_HEIGHT_RATIO, SHADOW_WIDTH_RATIO, eyeLayout } from "@/lib/lp-eye-level"
import { LP_KID, gradeTitle } from "@/lib/lp-experience"
import { GRADES, gradeOf, gradeTransforms, sightOf, type GradeKey } from "@/lib/lp-kid"
import { useLpHome } from "./home"
import { Phrases } from "./title"
import { useInView } from "./use-in-view"
import { useReducedMotion } from "./use-reduced-motion"
import s from "./kid.module.css"

const IMAGES = "/images/lp/six"
/** 画面に入ってから、大人の目の高さを見せておく時間 */
const LOWER_DELAY_MS = 1100
const EYES = GRADES.map((grade) => grade.eye)
const HIGHEST = Math.max(...EYES)
const LOWEST = Math.min(...EYES)
const markTop = (eye: number) => `${((HIGHEST - eye) / (HIGHEST - LOWEST)) * 100}%`

/** 背くらべの柱で学年を選ぶと、その学年の目の高さから同じ交差点が見える */
export function LpKidEyes() {
  const { grade, chooseGrade } = useLpHome()
  const [shown, setShown] = useState<GradeKey>("adult")
  const touched = useRef(false)
  const stage = useRef<HTMLDivElement>(null)
  const road = useRef<HTMLImageElement>(null)
  const car = useRef<HTMLImageElement>(null)
  const shadow = useRef<HTMLDivElement>(null)
  const hedge = useRef<HTMLImageElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const scene = useRef<HTMLDivElement>(null)
  const inView = useInView(stage, 0.45)
  const reduced = useReducedMotion()
  const current = gradeOf(shown)
  const { eye } = current
  const sight = sightOf(eye)

  const fit = useCallback(() => {
    const element = stage.current
    if (!element || element.clientWidth === 0) return
    const layout = eyeLayout(element.clientWidth, element.clientHeight)
    const put = (target: HTMLElement | null, transform: string, width?: number, height?: number) => {
      if (!target) return
      target.style.transform = transform
      if (width !== undefined) target.style.width = `${width}px`
      if (height !== undefined) target.style.height = `${height}px`
    }
    const next = gradeTransforms(layout, eye)
    put(scene.current, next.scene)
    put(road.current, next.road, layout.width, layout.height)
    put(car.current, next.car, layout.width * CAR_WIDTH_RATIO)
    put(ghost.current, next.car, layout.width * CAR_WIDTH_RATIO)
    put(shadow.current, next.shadow, layout.width * SHADOW_WIDTH_RATIO, layout.height * SHADOW_HEIGHT_RATIO)
    put(hedge.current, next.hedge, layout.width * HEDGE_WIDTH_RATIO)
    element.dataset.ready = "true"
  }, [eye])

  useEffect(() => {
    fit()
    if (!stage.current || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(fit)
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [fit])

  // まず大人の見え方を見せてから、うちの子(選ぶまでは1年生)の高さへ下げる
  useEffect(() => {
    if (!inView || touched.current) return
    const timer = setTimeout(() => { touched.current = true; setShown(grade) }, reduced ? 0 : LOWER_DELAY_MS)
    return () => clearTimeout(timer)
  }, [inView, grade, reduced])

  const choose = (key: GradeKey) => {
    touched.current = true
    setShown(key)
    if (key === "adult") return
    trackEvent("lp_kid_grade", { grade: key })
    chooseGrade(key)
  }

  return (
    <section id="kid" className={s.section}>
      <div className={`lp-wrap ${s.head}`}>
        <h2 className="lp-title"><Phrases parts={LP_KID.title} breakAfter={0} /></h2>
        <p>{LP_KID.body}</p>
      </div>
      <div ref={stage} className={s.stage} data-sight={sight}>
        {/* 最初の体験(eye-level.tsx)と同じ写真の重ね合わせ */}
        {/* eslint-disable @next/next/no-img-element */}
        <div ref={scene} className={s.scene}>
          <img ref={road} src={`${IMAGES}/road.webp`} alt={`${current.label}の目の高さから見た交差点。${LP_KID.sights[sight]}`} loading="lazy" draggable={false} />
          <div ref={shadow} className={s.shadow} />
          <img ref={car} src={`${IMAGES}/car.webp`} alt="" loading="lazy" draggable={false} />
          <img ref={hedge} src={`${IMAGES}/hedge.webp`} alt="" loading="lazy" draggable={false} />
          {/* 生け垣に隠れた車を、あとから透かして見せる */}
          <div ref={ghost} className={s.ghost} aria-hidden="true">
            <img src={`${IMAGES}/car.webp`} alt="" loading="lazy" draggable={false} />
            <span>{LP_KID.ghost}</span>
          </div>
        </div>
        {/* eslint-enable @next/next/no-img-element */}
        <div className={s.shade} />
        <div className={s.pillar} role="group" aria-label={LP_KID.pillar}>
          <div>
            {GRADES.map((item) => (
              <button key={item.key} type="button" aria-pressed={item.key === shown} onClick={() => choose(item.key)} style={{ top: markTop(item.eye) }}>
                <span>{item.label}</span>
                <small>{item.eye}<i>cm</i></small>
              </button>
            ))}
          </div>
        </div>
        <div className={s.words} aria-live="polite">
          <h3><Phrases parts={gradeTitle(current)} /></h3>
          <p>{LP_KID.sights[sight]}</p>
        </div>
      </div>
      <div className={`lp-wrap ${s.foot}`}>
        <Link href={LP_SIGNUP.href} className="lp-btn" onClick={() => trackEvent("lp_kid_signup")}>{LP_KID.cta}</Link>
        <small>{LP_KID.source}</small>
      </div>
    </section>
  )
}
