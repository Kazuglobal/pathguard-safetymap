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
  type EyePose,
  type EyeStep,
} from "@/lib/lp-eye-level"
import { FILMS, createFilmDeck, type FilmName } from "./film-deck"

/** 押し続けて最後まで進む秒数・離して戻る秒数・車が飛び出す秒数 */
const FORWARD_SECONDS = 1.9
const BACK_SECONDS = 0.7
const OUT_SECONDS = 2.6
/** 動画がこの秒数進まなければ、写真の重ね合わせに切り替える */
const STALL_SECONDS = 0.5
const MAX_FRAME_SECONDS = 0.05
/** 車が着いたあと、触られないまま待つ秒数(1回目・2回目)。そのたびに NUDGE_SECONDS 秒かけて、少しだけ視線を下げて戻す */
const NUDGE_AFTER_SECONDS = [1.4, 4] as const
const NUDGE_SECONDS = 1.7
const NUDGE_DEPTH = 0.34
/** 車が生け垣のかげに着いたとみなす差。動画の最初のコマと位置がそろう */
const ARRIVED = 0.012

const START_POSE: EyePose = { crouch: 0, lean: 0, carX: CAR_START_X, walk: 0 }
const REST_POSES: Record<EyeStep, EyePose> = {
  adult: { crouch: 0, lean: 0, carX: CAR_WAIT_X, walk: 0 },
  child: { crouch: 1, lean: 0, carX: CAR_WAIT_X, walk: 0 },
  going: { crouch: 1, lean: 0, carX: CAR_WAIT_X, walk: 0 },
  walk: { crouch: 1, lean: 0, carX: CAR_OUT_X, walk: 1 },
  stop: { crouch: 1, lean: 0, carX: CAR_WAIT_X, walk: 0 },
  seen: { crouch: 1, lean: 1, carX: CAR_WAIT_X, walk: 0 },
}

/** この1回の動きを動画で見せるか、写真で見せるか。途中で動画の準備ができても乗り換えない(始めに戻って見えるため) */
type Route = { by: "film"; name: FilmName; time: number; stalled: number; rewindAt: number | null } | { by: "photo" } | null

/**
 * しゃがむ・進む・のぞくの動き。
 * 動画が使えるときは動画を、使えないとき(まだ届いていない・再生を断られた・途中で止まった)は道・車・生け垣の写真の重ね合わせを動かす。
 * 毎フレーム変わる値は React の state にせず、DOM の transform だけを書きかえる。
 */
export function useEyeLevel(reduced: boolean) {
  const [step, setStep] = useState<EyeStep>("adult")
  const [deck] = useState(createFilmDeck)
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

  const stepRef = useRef<EyeStep>("adult")
  const holding = useRef(false)
  /** 押し続けなくても最後まで進める(読み上げソフトなど、長押しができない人のため) */
  const automatic = useRef(false)
  const pose = useRef<EyePose>(START_POSE)
  const route = useRef<Route>(null)
  const carSpeed = useRef(0)
  const layout = useRef<EyeLayout | null>(null)
  /** 触られていない時間と、誘いの動きを見せた回数 */
  const idle = useRef({ seconds: 0, times: 0 })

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

  const begin = useCallback((name: FilmName) => {
    if (!deck.usable(name)) {
      route.current = { by: "photo" }
      return
    }
    route.current = { by: "film", name, time: 0, stalled: 0, rewindAt: null }
    deck.show(name)
  }, [deck])

  const go = useCallback((next: EyeStep) => {
    const played = route.current?.by === "film" ? deck.get(route.current.name) : null
    // 最後まで再生した動画だけ、そのまま最後のコマを見せる。それ以外は同じ位置の写真に戻す(文と逆の絵を残さない)
    const finished = route.current?.by === "film" && played?.ended === true && next !== "adult" ? route.current.name : null
    stepRef.current = next
    holding.current = false
    automatic.current = false
    route.current = null
    carSpeed.current = 0
    ring.current?.style.setProperty("--progress", "0")
    setStep(next)
    pose.current = next === "adult" && !reduced ? START_POSE : REST_POSES[next]
    deck.show(finished)
    if (next === "going") begin("out")
    draw()
  }, [begin, deck, draw, reduced])

  const choose = useCallback((choice: "walk" | "stop" | "adult") => {
    if (choice !== "adult") trackEvent("lp_eye_choice", { choice })
    go(choice === "walk" ? (reduced ? "walk" : "going") : choice)
  }, [go, reduced])

  const finish = useCallback(() => {
    const next: EyeStep = stepRef.current === "adult" ? "child" : "seen"
    trackEvent(next === "child" ? "lp_eye_crouch" : "lp_eye_peek")
    go(next)
  }, [go])

  const loadAll = useCallback(() => {
    if (layout.current) deck.load(FILMS, layout.current.orientation)
  }, [deck])

  const hold = useCallback((value: boolean) => {
    if (automatic.current) return
    holding.current = value
    if (value) loadAll()
  }, [loadAll])

  /** 長押しをせずに進める。動きを減らす設定ではすぐ次の場面へ、それ以外は自動で最後まで動かす */
  const advance = useCallback(() => {
    if (reduced) {
      finish()
      return
    }
    automatic.current = true
    holding.current = true
    loadAll()
  }, [finish, loadAll, reduced])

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
      // 向きが変わったら、動画をその向きのものに替える。動いている途中なら、残りは写真で続ける
      if (before && before !== next.orientation) {
        if (route.current) route.current = { by: "photo" }
        deck.show(null)
        deck.load(deck.loaded(), next.orientation)
      }
      draw()
    }
    resize()
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize)
    observer?.observe(element)
    const start = () => { if (layout.current) deck.load(["crouch"], layout.current.orientation) }
    if (document.readyState === "complete") start()
    else window.addEventListener("load", start, { once: true })
    return () => {
      observer?.disconnect()
      window.removeEventListener("load", start)
    }
  }, [deck, draw])

  // 動かす
  useEffect(() => {
    if (reduced) {
      // 車が動いている途中で設定が変わったら、結果の場面へ進める
      go(stepRef.current === "going" ? "walk" : stepRef.current)
      return
    }
    const element = stage.current
    if (!element) return
    let frame = 0
    let last = 0

    /** 動画を進める(離したら戻す)。返すのは進み具合。止まってしまったら null を返し、続きは写真で見せる */
    const runFilm = (seconds: number, forward: boolean, playSeconds: number): number | null => {
      const current = route.current
      if (current?.by !== "film") return null
      const video = deck.get(current.name)
      if (!video || deck.isBroken(current.name)) return null
      const end = video.duration - 0.06
      if (forward) {
        if (video.ended) return 1
        deck.play(current.name, playSeconds)
        const moved = video.currentTime !== current.time
        const stalled = moved ? 0 : current.stalled + seconds
        route.current = { ...current, time: video.currentTime, stalled, rewindAt: null }
        if (stalled > STALL_SECONDS) {
          deck.fail(current.name)
          return null
        }
        return Math.min(0.999, clamp01(video.currentTime / end))
      }
      if (!video.paused) video.pause()
      // コマの移動が遅い端末でも同じ時間で戻るように、戻す先は時計で決めて、移動が終わるたびに追いつかせる
      const target = Math.max(0, (current.rewindAt ?? video.currentTime) - (seconds * video.duration) / BACK_SECONDS)
      if (!video.seeking && video.currentTime !== target) video.currentTime = target
      route.current = { ...current, stalled: 0, rewindAt: target }
      return clamp01(target / end)
    }

    /** 押している間は進み、離すと戻る値を1コマ分動かす */
    const runHold = (name: FilmName, value: number, seconds: number): number => {
      if (!route.current) {
        if (!holding.current) return 0
        begin(name)
      }
      if (route.current?.by === "film") {
        const progress = runFilm(seconds, holding.current, FORWARD_SECONDS)
        if (progress === null) route.current = { by: "photo" }
        else value = progress
      } else {
        value = clamp01(value + (holding.current ? seconds / FORWARD_SECONDS : -seconds / BACK_SECONDS))
      }
      if (value === 0 && !holding.current) {
        route.current = null
        deck.show(null)
      }
      return value
    }

    /** 誘いの動き。押したらすぐやめて、もう見せない */
    const runNudge = (seconds: number): number => {
      if (holding.current || route.current) {
        idle.current = { seconds: 0, times: NUDGE_AFTER_SECONDS.length }
        return 0
      }
      const wait = NUDGE_AFTER_SECONDS[idle.current.times]
      if (wait === undefined) return 0
      const passed = idle.current.seconds + seconds
      const progress = (passed - wait) / NUDGE_SECONDS
      idle.current = progress >= 1 ? { seconds: 0, times: idle.current.times + 1 } : { ...idle.current, seconds: passed }
      return progress <= 0 || progress >= 1 ? 0 : NUDGE_DEPTH * Math.sin(progress * Math.PI) ** 2
    }

    const runOut = (current: EyePose, seconds: number): EyePose => {
      if (route.current?.by === "film") {
        const progress = runFilm(seconds, true, OUT_SECONDS)
        if (progress !== null) return progress === 1 ? REST_POSES.walk : current
        // 動画が止まったら、車が出てくる直前から写真で見せる
        route.current = { by: "photo" }
        return { ...current, walk: 0.45 }
      }
      const walk = clamp01(current.walk + seconds / 1.1)
      if (walk <= 0.45) return { ...current, walk }
      carSpeed.current = Math.min(0.62, carSpeed.current + seconds * 2.2)
      const carX = current.carX + Math.min(carSpeed.current, (CAR_OUT_X + 0.01 - current.carX) * 5) * seconds
      return carX >= CAR_OUT_X ? REST_POSES.walk : { ...current, walk, carX }
    }

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const seconds = Math.max(0, Math.min(MAX_FRAME_SECONDS, (now - last) / 1000))
      last = now
      const current = pose.current
      const step = stepRef.current
      if (step === "adult") {
        const eased = current.carX + (CAR_WAIT_X - current.carX) * (1 - Math.pow(0.18, seconds))
        const carX = holding.current ? Math.min(CAR_WAIT_X, eased + seconds * 1.6) : eased
        // 車が着くまでは、しゃがみ始めない
        const arrived = carX >= CAR_WAIT_X - ARRIVED
        const nudge = arrived ? runNudge(seconds) : 0
        const crouch = arrived ? runHold("crouch", nudge > 0 || idle.current.seconds > 0 ? 0 : current.crouch, seconds) : 0
        pose.current = { ...current, carX, crouch: Math.max(crouch, nudge) }
        ring.current?.style.setProperty("--progress", String(crouch))
        if (crouch === 1) finish()
      } else if (step === "stop") {
        const lean = runHold("peek", current.lean, seconds)
        pose.current = { ...current, lean }
        ring.current?.style.setProperty("--progress", String(lean))
        if (lean === 1) finish()
      } else if (step === "going") {
        pose.current = runOut(current, seconds)
        if (pose.current === REST_POSES.walk) go("walk")
      }
      draw()
    }

    const run = (visible: boolean) => {
      cancelAnimationFrame(frame)
      if (!visible) {
        holding.current = automatic.current
        if (route.current?.by === "film") deck.get(route.current.name)?.pause()
        return
      }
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
  }, [begin, deck, draw, finish, go, reduced])

  // 描画のたびに付け直さないように、動画ごとの ref を1回だけ作る
  const [filmRefs] = useState(() => Object.fromEntries(FILMS.map((name) => [name, (video: HTMLVideoElement | null) => deck.attach(name, video)])) as Record<FilmName, (video: HTMLVideoElement | null) => void>)

  return { step, refs: { stage, scene, road, car, shadow, hedge, edge, meter, meterValue, ring }, filmRefs, choose, advance, hold }
}
