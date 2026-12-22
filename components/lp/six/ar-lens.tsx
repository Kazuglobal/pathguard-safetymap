"use client"

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { trackEvent } from "@/lib/analytics"
import { LP_LENS } from "@/lib/lp-experience"
import { Phrases } from "./title"
import { useInView } from "./use-in-view"
import { useReducedMotion } from "./use-reduced-motion"
import s from "./scenes.module.css"

const ROAD = { width: 1536, height: 1024 } as const
const KEY_STEP = 0.05
/** スマホを枠の外へ出せる割合。端のピンも画面の中央に入れられるようにする */
const OVERFLOW = 0.2
/** ピンの文字が枠の端で切れないようにする余白 */
const PIN_MARGIN = 84
const KEYS: Record<string, readonly [number, number]> = { ArrowLeft: [-KEY_STEP, 0], ArrowRight: [KEY_STEP, 0], ArrowUp: [0, -KEY_STEP], ArrowDown: [0, KEY_STEP] }
const between = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** 道の写真の上でスマホを動かすと、画面の中にだけ事故や報告のピンが見える(AR の見本。端末のカメラは使わない) */
export function LpArLens() {
  const [found, setFound] = useState<readonly number[]>([])
  const box = useRef<HTMLDivElement>(null)
  const phone = useRef<HTMLDivElement>(null)
  const inside = useRef<HTMLDivElement>(null)
  const at = useRef({ x: 0.3, y: 0.1 })
  const touched = useRef(false)
  const inView = useInView(box)
  const reduced = useReducedMotion()

  const place = useCallback((x: number, y: number) => {
    const area = box.current
    const device = phone.current
    const screen = inside.current
    if (!area || !device || !screen || area.clientWidth === 0) return
    const { clientWidth: width, clientHeight: height } = area
    const { offsetWidth: w, offsetHeight: h, clientLeft: border } = device
    const next = { x: between(x, -OVERFLOW, 1 + OVERFLOW - w / width), y: between(y, 0, 1 - h / height) }
    at.current = next
    const left = next.x * width
    const top = next.y * height
    device.style.transform = `translate3d(${left}px, ${top}px, 0)`
    screen.style.width = `${width}px`
    screen.style.height = `${height}px`
    screen.style.transform = `translate3d(${-left - border}px, ${-top - border}px, 0)`
    const scale = Math.max(width / ROAD.width, height / ROAD.height)
    const seen: number[] = []
    LP_LENS.spots.forEach((spot, index) => {
      const pinX = between(width / 2 + (spot.x - 0.5) * ROAD.width * scale, PIN_MARGIN, width - PIN_MARGIN)
      const pinY = height / 2 + (spot.y - 0.5) * ROAD.height * scale
      const pin = screen.children[index] as HTMLElement | undefined
      if (pin) { pin.style.left = `${pinX}px`; pin.style.top = `${pinY}px` }
      if (pinX > left + w * 0.2 && pinX < left + w * 0.8 && pinY > top + 60 && pinY < top + h - 10) seen.push(index)
    })
    setFound((before) => (seen.every((index) => before.includes(index)) ? before : [...new Set([...before, ...seen])]))
  }, [])

  useEffect(() => {
    const area = box.current
    if (!area) return
    const fit = () => place(at.current.x, at.current.y)
    fit()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(fit)
    observer.observe(area)
    return () => observer.disconnect()
  }, [place])

  // 触られるまでは、ゆっくり動かして「動かせる」ことを伝える
  useEffect(() => {
    if (!inView || reduced || touched.current) return
    let frame = requestAnimationFrame(function sway(now) {
      if (touched.current) return
      place(0.3 + Math.sin(now * 0.0005) * 0.16, 0.11)
      frame = requestAnimationFrame(sway)
    })
    return () => cancelAnimationFrame(frame)
  }, [inView, reduced, place])

  useEffect(() => {
    if (touched.current && found.length === LP_LENS.spots.length) trackEvent("lp_lens_all_found")
  }, [found])

  const aim = (event: PointerEvent<HTMLDivElement>) => {
    const device = phone.current
    if (!device) return
    touched.current = true
    const rect = event.currentTarget.getBoundingClientRect()
    place((event.clientX - rect.left - device.offsetWidth / 2) / rect.width, (event.clientY - rect.top - device.offsetHeight / 2) / rect.height)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const move = KEYS[event.key]
    if (!move) return
    event.preventDefault()
    touched.current = true
    place(at.current.x + move[0], at.current.y + move[1])
  }

  return (
    <section id="ar" className={s.lens}>
      <div className={`lp-wrap ${s.head}`}>
        <h2 className="lp-title"><Phrases parts={LP_LENS.title} breakAfter={0} /></h2>
        <div>
          <p>{LP_LENS.body}</p>
          <ul className={s.found} aria-label="見つけた場所">
            {LP_LENS.spots.map((spot, index) => (
              <li key={spot.label} data-found={found.includes(index)}>{spot.label}<span className="sr-only">{found.includes(index) ? "(見つけた)" : "(まだ)"}</span></li>
            ))}
          </ul>
        </div>
      </div>
      <div
        ref={box}
        className={s.lensRoad}
        role="application"
        tabIndex={0}
        aria-label="道の写真。矢印キーでスマホを動かせます"
        onPointerDown={aim}
        onPointerMove={(event) => { if (event.pointerType === "mouse" || event.buttons) aim(event) }}
        onKeyDown={onKeyDown}
      >
        <div className={s.lensBack} />
        <div ref={phone} className={s.device}>
          <div ref={inside} className={s.deviceScreen}>
            {LP_LENS.spots.map((spot) => (
              <div key={spot.label} className={s.pin} data-kind={spot.kind}>{spot.lines[0]}<br />{spot.lines[1]}</div>
            ))}
          </div>
        </div>
      </div>
      <p className={`lp-wrap ${s.lensNote}`}>{LP_LENS.note}</p>
    </section>
  )
}
