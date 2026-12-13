"use client"

import { useEffect, useRef, useState } from "react"
import { Pause, Play } from "lucide-react"
import s from "./lp-play.module.css"

// Messiedo Xadinho / Pexels. Two separate takes, cut at 7.4s.
// https://www.pexels.com/video/peaceful-japanese-suburban-road-scene-37319594/
// https://www.pexels.com/video/urban-street-scene-with-bridge-in-japan-37319596/
const fullView = "/images/lp/street/school-road.webp"
const closeView = "/images/lp/street/corner-before.webp"
const cut = 7.4

export function LpStreetView() {
  const video = useRef<HTMLVideoElement>(null)
  const [close, setClose] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const [paused, setPaused] = useState(false)
  const [inView, setInView] = useState(false)
  const [reduced, setReduced] = useState(false)
  const [requested, setRequested] = useState(false)

  useEffect(() => {
    const clip = video.current
    if (!clip) return
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => {
      setReduced(motion.matches)
      setRequested(false)
    }
    update()
    motion.addEventListener?.("change", update)
    let visible = !window.IntersectionObserver
    const sync = () => setInView(visible && !document.hidden)
    const observer = window.IntersectionObserver && new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    observer?.observe(clip)
    document.addEventListener("visibilitychange", sync)
    sync()
    return () => {
      observer?.disconnect()
      document.removeEventListener("visibilitychange", sync)
      motion.removeEventListener?.("change", update)
    }
  }, [])

  useEffect(() => {
    const clip = video.current
    if (!clip || failed) return
    if (!inView || paused || (reduced && !requested)) {
      if (!clip.paused) clip.pause()
      return
    }
    void clip.play().catch(error => {
      if (error.name !== "AbortError") setPaused(true)
    })
  }, [inView, paused, reduced, requested, failed])

  function select(detail: boolean) {
    setClose(detail)
    if (!failed && video.current) video.current.currentTime = detail ? cut : 0
  }

  return (
    <div className={s.world}>
      <div className={s.viewport}>
        <video ref={video} muted loop playsInline preload="none"
          src={failed ? undefined : "/videos/lp/school-road.mp4"}
          poster={close ? closeView : fullView}
          aria-label="住宅街の交差点。高架の下を行き交う車と横断歩道"
          onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onTimeUpdate={e => { if (!failed) setClose(e.currentTarget.currentTime >= cut) }}
          onError={() => { setFailed(true); setPlaying(false) }} />
      </div>
      <div className={s.console} role="group" aria-label="交差点の映像">
        <button type="button" aria-pressed={!close} onClick={() => select(false)}>交差点の全景</button>
        <button type="button" aria-pressed={close} onClick={() => select(true)}>横断歩道</button>
        {!failed && <button type="button" aria-label={playing ? "映像を一時停止" : "映像を再生"}
          onClick={() => { setPaused(playing); setRequested(!playing) }}>
          {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
        </button>}
      </div>
    </div>
  )
}
