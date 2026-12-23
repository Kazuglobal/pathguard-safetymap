"use client"

import { useState } from "react"
import { trackEvent } from "@/lib/analytics"
import { LP_DAYLIGHT } from "@/lib/lp-experience"
import s from "./scenes.module.css"

const { clothes } = LP_DAYLIGHT
type ClothesKey = (typeof clothes.options)[number]["key"]
/** 距離の目盛りの右の端(m) */
const FAR = 66
const at = (meters: number) => `${(meters / FAR) * 100}%`

/** 夜道で、車から何m手前で見えるか。止まれる距離と比べる */
export function NightClothes() {
  const [key, setKey] = useState<ClothesKey>("dark")
  const chosen = clothes.options.find((option) => option.key === key) ?? clothes.options[0]
  const inTime = chosen.meters >= clothes.stopping
  const distance = `約${chosen.meters}m${chosen.over ? "以上" : ""}`

  return (
    <div className={s.clothes}>
      <div className={s.clothesTabs} role="group" aria-label={clothes.label}>
        {clothes.options.map((option) => (
          <button key={option.key} type="button" aria-pressed={option.key === key} onClick={() => { trackEvent("lp_clothes", { clothes: option.key }); setKey(option.key) }}>
            {option.label}
          </button>
        ))}
      </div>
      <div className={s.distance} data-in-time={inTime} aria-hidden="true">
        <i style={{ width: at(chosen.meters) }} />
        <span className={s.stopLine} style={{ left: at(clothes.stopping) }}><small>止まれる距離</small>約{clothes.stopping}m</span>
        <span className={s.person} style={{ left: at(chosen.meters) }}>{distance}</span>
      </div>
      <p aria-live="polite"><b>{distance}手前で見えます。</b>{inTime ? clothes.inTime : clothes.late}</p>
      <small>{clothes.note}出典: <a href={clothes.source.href} target="_blank" rel="noopener noreferrer">{clothes.source.label}</a></small>
    </div>
  )
}
