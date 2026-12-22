"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { trackEvent } from "@/lib/analytics"
import {
  CAR_OUT_X,
  CAR_START_X,
  CAR_WAIT_X,
  CAR_WIDTH_RATIO,
  HEDGE_WIDTH_RATIO,
  SHADOW_HEIGHT_RATIO,
  SHADOW_WIDTH_RATIO,
  clamp01,
  eyeHeightCm,
  eyeLayout,
  eyeTransforms,
  smooth,
  type EyeLayout,
  type EyeOrientation,
  type EyePose,
  type EyeStep,
} from "@/lib/lp-eye-level"

export type FilmName = "crouch" | "out" | "peek"
const FILMS: readonly FilmName[] = ["crouch", "out", "peek"]

/** 押し続けて最後まで進む秒数と、離して戻る秒数 */
const FORWARD_SECONDS = 1.9
const BACK_SECONDS = 0.7
const MAX_FRAME_SECONDS = 0.05

const filmSrc = (name: FilmName, orientation: EyeOrientation) => `/videos/lp/six/${name}-${orientation}.mp4`

/** 通信量や動きを減らす設定の人には動画を読み込まない(写真の重ね合わせだけで同じ体験ができる)。最初の描画では設定がまだ分からないので、読み込む直前に確かめる */
const avoidsFilms = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true ||
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true

const START_POSE: EyePose = { crouch: 0, lean: 0, carX: CAR_START_X, walk: 0 }
const REST_POSES: Record<EyeStep, EyePose> = {
  adult: { crouch: 0, lean: 0, carX: CAR_WAIT_X, walk: 0 },
  child: { crouch: 1, lean: 0, carX: CAR_WAIT_X, walk: 0 },
  going: { crouch: 1, lean: 0, carX: CAR_WAIT_X, walk: 0 },
  walk: { crouch: 1, lean: 0, carX: CAR_OUT_X, walk: 1 },
  stop: { crouch: 1, lean: 0, carX: CAR_WAIT_X, walk: 0 },
  seen: { crouch: 1, lean: 1, carX: CAR_WAIT_X, walk: 0 },
}

/**
 * しゃがむ・進む・のぞくの動き。
 * 動画が用意できていれば動画を、まだ(または読めない)ときは道・車・生け垣の写真の重ね合わせを動かす。
 * 毎フレーム変わる値は React の state にせず、DOM の transform だけを書きかえる。
 */
export function useEyeLevel(reduced: boolean) {
  const [step, setStep] = useState<EyeStep>("adult")
  const stage = useRef<HTMLElement>(null)
  const scene = useRef<HTMLDivElement>(null)
  const road = useRef<HTMLImageElement>(null)
  const car = useRef<HTMLImageElement>(null)
  const shadow = useRef<HTMLDivElement>(null)
  const hedge = useRef<HTMLImageElement>(null)
  const edge = useRef<HTMLDivElement>(null)
  const meter = useRef<HTMLDivElement>(null)
  const meterValue = useRef<HTMLElement>(null)
  const ring = useRef<HTMLSpanElement>(null)
  const films = useRef<Record<FilmName, HTMLVideoElement | null>>({ crouch: null, out: null, peek: null })

  const stepRef = useRef<EyeStep>("adult")
  const holding = useRef(false)
  const pose = useRef<EyePose>(START_POSE)
  const carSpeed = useRef(0)
  const layout = useRef<EyeLayout | null>(null)
  const broken = useRef(new Set<FilmName>())
  /** 離したあとに戻している途中の時刻(秒)。戻していなければ null */
  const rewindAt = useRef<number | null>(null)

  const draw = useCallback(() => {
    if (!layout.current) return
    const next = eyeTransforms(layout.current, pose.current)
    const put = (element: HTMLElement | null, transform: string) => { if (element) element.style.transform = transform }
    put(scene.current, next.scene)
    put(road.current, next.road)
    put(car.current, next.car)
    put(shadow.current, next.shadow)
    put(hedge.current, next.hedge)
    const down = smooth(pose.current.crouch)
    if (edge.current) edge.current.style.opacity = String(down * (1 - smooth(pose.current.lean) * 0.5))
    meter.current?.style.setProperty("--down", String(down))
    if (meterValue.current) meterValue.current.textContent = String(eyeHeightCm(pose.current.crouch))
  }, [])

  const film = useCallback((name: FilmName) => {
    const video = films.current[name]
    return video && !broken.current.has(name) && video.readyState >= 2 && video.duration > 0 ? video : null
  }, [])

  const show = useCallback((name: FilmName | null) => {
    for (const key of FILMS) {
      const video = films.current[key]
      if (video) video.dataset.on = String(key === name && film(key) !== null)
    }
  }, [film])

  const load = useCallback((names: readonly FilmName[]) => {
    const orientation = layout.current?.orientation
    if (!orientation || avoidsFilms()) return
    for (const name of names) {
      const video = films.current[name]
      const src = filmSrc(name, orientation)
      if (!video || video.getAttribute("src") === src) continue
      broken.current.delete(name)
      video.dataset.on = "false"
      video.src = src
      video.load()
    }
  }, [])

  const play = useCallback((name: FilmName, rate: number) => {
    const video = films.current[name]
    if (!video) return
    video.playbackRate = rate
    // 途中で止めたときの AbortError は失敗ではない
    video.play()?.catch((error: DOMException) => { if (error.name !== "AbortError") broken.current.add(name) })
  }, [])

  const go = useCallback((next: EyeStep) => {
    stepRef.current = next
    holding.current = false
    rewindAt.current = null
    ring.current?.style.setProperty("--progress", "0")
    setStep(next)
    if (next === "adult") pose.current = START_POSE
    else if (next !== "going") pose.current = REST_POSES[next]
    if (reduced) {
      show(null)
      pose.current = REST_POSES[next]
      draw()
      return
    }
    const rewind = (name: FilmName) => {
      const video = film(name)
      if (video) { video.pause(); video.currentTime = 0 }
    }
    if (next === "adult") { rewind("crouch"); show(null) }
    if (next === "child") { films.current.crouch?.pause(); show(film("crouch") ? "crouch" : null) }
    if (next === "stop") { rewind("peek"); show(film("peek") ? "peek" : null) }
    if (next === "going") {
      carSpeed.current = 0
      if (film("out")) { rewind("out"); show("out"); play("out", 1.15) } else show(null)
    }
    draw()
  }, [draw, film, play, reduced, show])

  const choose = useCallback((choice: "walk" | "stop" | "adult") => {
    if (choice !== "adult") trackEvent("lp_eye_choice", { choice })
    go(choice === "walk" ? (reduced ? "walk" : "going") : choice)
  }, [go, reduced])

  const finish = useCallback(() => {
    const next: EyeStep = stepRef.current === "adult" ? "child" : "seen"
    trackEvent(next === "child" ? "lp_eye_crouch" : "lp_eye_peek")
    go(next)
  }, [go])

  const hold = useCallback((value: boolean) => {
    holding.current = value
    if (value) load(FILMS)
  }, [load])

  // 大きさ合わせと、最初の動画の読み込み(ページの表示が終わってから)
  useEffect(() => {
    const element = stage.current
    if (!element) return
    const resize = () => {
      const before = layout.current?.orientation
      const next = eyeLayout(element.clientWidth, element.clientHeight)
      layout.current = next
      const size = (target: HTMLElement | null, width: number, height?: number) => {
        if (!target) return
        target.style.width = `${width}px`
        if (height !== undefined) target.style.height = `${height}px`
      }
      size(road.current, next.width, next.height)
      size(car.current, next.width * CAR_WIDTH_RATIO)
      size(hedge.current, next.width * HEDGE_WIDTH_RATIO)
      size(shadow.current, next.width * SHADOW_WIDTH_RATIO, next.height * SHADOW_HEIGHT_RATIO)
      element.dataset.ready = "true"
      // 向きが変わったら、読み込み済みの動画をその向きのものに替える
      if (before && before !== next.orientation) {
        load(FILMS.filter((name) => films.current[name]?.hasAttribute("src")))
        show(null)
      }
      draw()
    }
    resize()
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize)
    observer?.observe(element)
    const start = () => load(["crouch"])
    if (!reduced) {
      if (document.readyState === "complete") start()
      else window.addEventListener("load", start, { once: true })
    }
    return () => {
      observer?.disconnect()
      window.removeEventListener("load", start)
    }
  }, [draw, load, reduced, show])

  // 動かす
  useEffect(() => {
    if (reduced) {
      pose.current = REST_POSES[stepRef.current]
      show(null)
      draw()
      return
    }
    const element = stage.current
    if (!element) return
    let frame = 0
    let last = 0

    /** 押している間は動画を進め、離すと巻き戻す。返すのは進み具合 */
    const runFilm = (name: FilmName, video: HTMLVideoElement, seconds: number) => {
      const end = video.duration - 0.06
      if (holding.current) {
        rewindAt.current = null
        if (video.paused && !video.ended) play(name, video.duration / FORWARD_SECONDS)
        return video.ended ? 1 : clamp01(video.currentTime / end)
      }
      if (!video.paused) video.pause()
      // コマの移動が遅い端末でも同じ時間で戻るように、戻す先は時計で決めて、移動が終わるたびに追いつかせる
      const target = Math.max(0, (rewindAt.current ?? video.currentTime) - (seconds * video.duration) / BACK_SECONDS)
      rewindAt.current = target
      if (!video.seeking && video.currentTime !== target) video.currentTime = target
      return clamp01(target / end)
    }
    const runPhotos = (value: number, seconds: number) =>
      clamp01(value + (holding.current ? seconds / FORWARD_SECONDS : -seconds / BACK_SECONDS))

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const seconds = Math.max(0, Math.min(MAX_FRAME_SECONDS, (now - last) / 1000))
      last = now
      const current = pose.current
      const step = stepRef.current
      if (step === "adult") {
        // 車が生け垣のかげに着いてから動画に切り替える(動画の最初のコマと位置がそろう)
        const eased = current.carX + (CAR_WAIT_X - current.carX) * (1 - Math.pow(0.18, seconds))
        const carX = holding.current ? Math.min(CAR_WAIT_X, eased + seconds * 1.6) : eased
        const video = film("crouch")
        const useFilm = video !== null && (carX >= CAR_WAIT_X - 0.012 || video.dataset.on === "true")
        if (useFilm && holding.current) show("crouch")
        const crouch = useFilm ? runFilm("crouch", video, seconds) : runPhotos(current.crouch, seconds)
        if (useFilm && !holding.current && crouch < 0.02) show(null)
        pose.current = { ...current, carX, crouch }
        ring.current?.style.setProperty("--progress", String(crouch))
        if (crouch === 1) finish()
      } else if (step === "stop") {
        const video = film("peek")
        if (video && video.dataset.on !== "true" && current.lean === 0) show("peek")
        const lean = video && video.dataset.on === "true" ? runFilm("peek", video, seconds) : runPhotos(current.lean, seconds)
        pose.current = { ...current, lean }
        ring.current?.style.setProperty("--progress", String(lean))
        if (lean === 1) finish()
      } else if (step === "going") {
        const video = film("out")
        if (video && video.dataset.on === "true") {
          if (video.ended) go("walk")
        } else {
          const walk = clamp01(current.walk + seconds / 1.1)
          let carX = current.carX
          if (walk > 0.45) {
            carSpeed.current = Math.min(0.62, carSpeed.current + seconds * 2.2)
            carX += Math.min(carSpeed.current, (CAR_OUT_X + 0.01 - carX) * 5) * seconds
          }
          pose.current = { ...current, walk, carX }
          if (carX >= CAR_OUT_X) go("walk")
        }
      }
      draw()
    }

    const run = (visible: boolean) => {
      cancelAnimationFrame(frame)
      if (!visible) { holding.current = false; return }
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
    if (typeof IntersectionObserver === "undefined") {
      run(true)
      return () => cancelAnimationFrame(frame)
    }
    const observer = new IntersectionObserver(([entry]) => run(entry.isIntersecting))
    observer.observe(element)
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [draw, film, finish, go, play, reduced, show])

  const filmRef = useCallback((name: FilmName) => (video: HTMLVideoElement | null) => { films.current[name] = video }, [])
  const onFilmError = useCallback((name: FilmName) => {
    broken.current.add(name)
    const video = films.current[name]
    if (video) video.dataset.on = "false"
  }, [])

  return { step, refs: { stage, scene, road, car, shadow, hedge, edge, meter, meterValue, ring }, filmRef, onFilmError, choose, finish, hold }
}
