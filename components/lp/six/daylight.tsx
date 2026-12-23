"use client"

import Image from "next/image"
import { useEffect, useRef, useState } from "react"
import { trackEvent } from "@/lib/analytics"
import { LP_DAYLIGHT } from "@/lib/lp-experience"
import { TOWN_PREFECTURES, capitalOf } from "@/lib/lp-town"
import { clockText, sunTimes } from "@/lib/sun"
import { ChoiceTabs } from "./choice-tabs"
import { useLpHome } from "./home"
import { NightClothes } from "./night-clothes"
import { Phrases, atCommas } from "./title"
import { useInView } from "./use-in-view"
import { useNear } from "./use-near"
import { useReducedMotion } from "./use-reduced-motion"
import s from "./scenes.module.css"

type SceneKey = (typeof LP_DAYLIGHT.scenes)[number]["key"]
const FILMS = [
  { key: "dusk", label: "夕方の同じ交差点。ライトをつけた車が通る" },
  { key: "rain", label: "強い雨の同じ交差点。水たまりに波紋が広がる" },
] as const
const TILT_DELAY_MS = 1500

/** 今日の日の入り。町を選んだ人にはその都道府県、まだの人には東京の時刻を出す */
function TodaySunset() {
  const { region } = useLpHome()
  const [today, setToday] = useState<Date | null>(null)
  useEffect(() => setToday(new Date()), [])
  if (!today) return null
  const name = TOWN_PREFECTURES.find(({ code }) => code === region.prefecture)?.name ?? "東京"
  return <p className={s.sunset}>今日の{name}の日の入りは、<b>{clockText(sunTimes(today, capitalOf(region.prefecture)).sunset)}</b></p>
}

/** 同じ道の朝・夕方・雨。雨では、かさを前に傾けると前が見えなくなる */
export function LpDaylight() {
  const [scene, setScene] = useState<SceneKey>("morning")
  const [tilted, setTilted] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const videos = useRef<Record<string, HTMLVideoElement | null>>({})
  const inView = useInView(box)
  const near = useNear(box)
  const reduced = useReducedMotion()
  const words = LP_DAYLIGHT.scenes.find((item) => item.key === scene) ?? LP_DAYLIGHT.scenes[0]

  // 見えている場面の動画だけを動かす(動きを減らす設定では、ポスターの写真のまま)
  useEffect(() => {
    for (const { key } of FILMS) {
      const video = videos.current[key]
      if (!video) continue
      if (inView && key === scene && !reduced) video.play()?.catch(() => { /* 再生できないときはポスターの写真を見せる */ })
      else video.pause()
    }
  }, [inView, scene, reduced])

  // 雨は、まっすぐ持ったかさを見せてから、傾けてみせる
  useEffect(() => {
    if (scene !== "rain" || reduced) return
    const timer = setTimeout(() => setTilted(true), TILT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [scene, reduced])

  const choose = (key: string) => {
    trackEvent("lp_daylight", { scene: key })
    setTilted(false)
    setScene(key as SceneKey)
  }

  return (
    <section id="daylight" className={s.section}>
      <div className={`lp-wrap ${s.row}`}>
        <h2 className="lp-title"><Phrases parts={LP_DAYLIGHT.title} breakAfter={0} /></h2>
        <ChoiceTabs label="時間と天気を選ぶ" options={LP_DAYLIGHT.scenes} value={scene} onChange={choose} />
      </div>
      <div ref={box} className={s.sky} data-scene={scene} data-tilted={tilted}>
        <Image src="/images/lp/six/road.webp" width={1536} height={1024} alt="朝の交差点" loading="lazy" data-show={scene === "morning"} />
        {FILMS.map(({ key, label }) => (
          <video
            key={key}
            ref={(element) => { videos.current[key] = element }}
            src={`/videos/lp/six/${key}.mp4`}
            poster={near ? `/images/lp/six/road-${key}.webp` : undefined}
            muted
            loop
            playsInline
            preload="none"
            aria-label={label}
            aria-hidden={scene !== key}
            data-show={scene === key}
          />
        ))}
        <Image src="/images/lp/six/umbrella.webp" width={1600} height={621} alt="" loading="lazy" className={s.umbrella} />
        <div className={s.skyWords}>
          {scene === "dusk" && <TodaySunset />}
          <h3 aria-live="polite"><Phrases parts={atCommas(words.title)} /></h3>
          <p>{words.body}</p>
          {scene === "dusk" && <NightClothes />}
          {scene === "rain" && (
            <div className={s.umbrellaButtons}>
              <button type="button" className="lp-btn lp-btn-light" aria-pressed={tilted} onClick={() => setTilted(true)}>{LP_DAYLIGHT.umbrella.tilt}</button>
              <button type="button" className="lp-btn lp-btn-light" aria-pressed={!tilted} onClick={() => setTilted(false)}>{LP_DAYLIGHT.umbrella.straight}</button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
