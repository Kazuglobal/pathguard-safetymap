"use client"

import { useState } from "react"
import { MapPin } from "lucide-react"
import s from "./lp-play.module.css"

const places = [
  { name: "桜の角", x: 32, y: 64, note: "高い塀で、右から来る車が見えにくい。", count: 8, children: 2 },
  { name: "公園前", x: 67, y: 64, note: "公園の出口と自転車の通り道が重なる。", count: 6, children: 3 },
  { name: "学校前", x: 67, y: 25, note: "朝は校門の前に車が集まる。", count: 5, children: 1 },
]

export function MapPractice({ mode }: { mode: string }) {
  const [place, setPlace] = useState(0)
  const [childrenOnly, setChildrenOnly] = useState(false)
  const [flood, setFlood] = useState(true)
  const [report, setReport] = useState("")
  const [preview, setPreview] = useState(false)
  const [park, setPark] = useState(false)
  const selected = places[place]
  const heat = mode === "heatmap"
  const hazard = mode === "hazard"
  const route = mode === "route"
  const reporting = mode === "report"
  return (
    <div className={s.play}>
      <div className={s.map}>
        <svg viewBox="0 0 500 300" role="img" aria-label={park ? "公園前を通る通学路の見本" : "桜の角を曲がる通学路の見本"}>
          <rect width="500" height="300" fill="#f3e7ca"/>
          {[0, 1, 2].map(i => <g key={i} transform={`translate(${i * 174} 0)`}>
            {[0, 1, 2].map(j => <g key={j} transform={`translate(0 ${j === 0 ? -33 : j === 1 ? 88 : 204})`}>
              <rect x="8" y="12" width="55" height="34" rx="4" fill="#ddbd94"/>
              <rect x="75" y="18" width="55" height="60" rx="5" fill="#e3c99e"/>
              <rect x="17" y="56" width="43" height="26" rx="4" fill="#e7b7a1"/>
              <circle cx="9" cy="54" r="9" fill="#94ba7d"/>
            </g>)}
          </g>)}
          <rect x="180" y="94" width="130" height="77" rx="12" fill="#add68e"/>
          <rect x="360" y="8" width="120" height="53" rx="5" fill="#f4b658"/>
          <path d="M0 75H500M0 192H500M160 0V300M335 0V300" stroke="white" strokeWidth="25"/>
          <path d="M25 300 Q90 242 212 265 T500 240" fill="none" stroke="#78c2de" strokeWidth="20"/>
          {hazard && <path fill="#237abc" opacity=".48" d={flood
            ? "M0 200 Q120 140 252 186 T500 145 V300H0Z"
            : "M0 245 Q168 191 278 240 T500 102 V300H0Z"}/>}
          <path d={park ? "M65 192H335V75H395" : "M65 192H160V75H395"} fill="none"
            stroke="#00784e" strokeLinecap="round" strokeLinejoin="round" strokeWidth="9"/>
          <circle cx="65" cy="192" r="10" stroke="white" strokeWidth="4" fill="#076349"/>
          <circle cx="395" cy="75" r="10" stroke="white" strokeWidth="4" fill="#076349"/>
          <g fontSize="18" fontWeight="bold" fill="#433225" textAnchor="middle">
            <text x="420" y="42">学校</text><text x="245" y="134">公園</text><text x="69" y="166">出発</text>
          </g>
        </svg>
        {!hazard && places.map((spot, i) => {
          if (route && i === 1 && !park) return null
          const count = childrenOnly ? spot.children : spot.count
          return (
            <button type="button" key={spot.name} aria-label={heat ? `${spot.name}、${count}件` : spot.name}
              className={heat ? s.count : s.marker} aria-pressed={place === i}
              style={{ left: spot.x + "%", top: spot.y + "%" }}
              onClick={() => { setPlace(i); setPreview(false) }}>
              {heat ? count : <MapPin fill="currentColor" stroke="white" size={32} />}
            </button>
          )
        })}
      </div>
      {heat && <div className={s.tools}>
        <button type="button" aria-pressed={!childrenOnly} onClick={() => setChildrenOnly(false)}>すべての事故</button>
        <button type="button" aria-pressed={childrenOnly} onClick={() => setChildrenOnly(true)}>子どもが関わる事故</button>
      </div>}
      {hazard && <div className={s.tools}>
        <button type="button" aria-pressed={flood} onClick={() => setFlood(true)}>洪水</button>
        <button type="button" aria-pressed={!flood} onClick={() => setFlood(false)}>津波</button>
      </div>}
      {route && <div className={s.tools}>
        <button type="button" aria-pressed={!park} onClick={() => { setPark(false); setPlace(0) }}>桜の角を曲がる</button>
        <button type="button" aria-pressed={park} onClick={() => { setPark(true); setPlace(1) }}>公園の前を通る</button>
      </div>}
      <p aria-live="polite">{hazard ? "青は浸水想定の見本です。緑の道と重なる区間を比べてみよう。" :
        heat ? `${selected.name}での事故は${childrenOnly ? selected.children : selected.count}件。ほかの数字も押してみよう。` :
        reporting ? `ピンで選んだ場所は「${selected.name}」。どんなことが気になった？` :
        `${selected.name}の報告　${selected.note}`}</p>
      {reporting && <>
        <div className={s.tools}>
          {["見通しが悪い", "車が多い", "道が狭い"].map(note => (
            <button type="button" key={note} aria-pressed={report === note}
              onClick={() => { setReport(note); setPreview(false) }}>{note}</button>
          ))}
          <button type="button" disabled={!report} onClick={() => setPreview(true)}>報告を確認</button>
        </div>
        {preview && <p role="status">下書き　{selected.name}で「{report}」。この体験では送信されません。</p>}
      </>}
      {!heat && !hazard && !reporting && <small>ピンを押すと、その場所の報告を読めます。</small>}
    </div>
  )
}
