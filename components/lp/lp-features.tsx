"use client"

import Image from "next/image"
import Link from "next/link"
import { useState } from "react"
import { LP_FEATURES } from "@/lib/lp-content"
import { stages } from "@/lib/hunter/adventure/stages"
import { MapPractice } from "./lp-map-practice"
import { HunterTry } from "./lp-photo-ai"
import { StreetExample, type RouteHeadline } from "./lp-route-lab"
import s from "./lp-play.module.css"

function StreetPins() {
  const [angle, setAngle] = useState(0)
  return (
    <div className={s.play}>
      <div className={s.camera}>
        <div style={{ transform: `translateX(${-angle}%)` }}>
          <Image src="/images/lp/street/street.webp" width={1080} height={960} alt="通学路の見本" unoptimized />
          <span>地域の報告</span><span>事故の記録</span>
        </div>
      </div>
      <label>カメラの向きを変える
        <input type="range" min={0} max={40} value={angle} onChange={e => setAngle(e.target.valueAsNumber)} />
      </label>
      <small>写真を使ったARの見本です。端末のカメラは使いません。</small>
    </div>
  )
}

function ReportPreview() {
  const [photo, setPhoto] = useState(true)
  return (
    <div className={s.play}>
      <div className={s.sheet}>
        <h4>通学路の危険箇所レポート</h4>
        <p>桜の角　見通しの悪い交差点</p>
        <Image src="/images/lp/street/town.webp" width={1200} height={660} alt="桜の角の地図" unoptimized />
        {photo && <Image src="/images/lp/street/street.webp" width={1080} height={960} alt="角の塀の写真" unoptimized />}
        <p>右の塀の向こうから来る車が見えにくい。</p>
      </div>
      <div className={s.tools}>
        <button type="button" aria-pressed={photo} onClick={() => setPhoto(true)}>写真つき</button>
        <button type="button" aria-pressed={!photo} onClick={() => setPhoto(false)}>学校向け・写真なし</button>
      </div>
      <small>PDFに載せる内容の見本です。</small>
    </div>
  )
}

function Quiz() {
  const [answer, setAnswer] = useState("")
  const stage = stages[0]
  return (
    <div className={s.play}>
      <Image className={s.picture} src="/images/lp/street/street.webp" width={1080} height={960} alt="塀のある交差点" unoptimized />
      <p>塀で横の道が見えないね。きみならどうする？</p>
      <div className={s.tools}>
        {[1, 0, 2].map(i => <button type="button" key={i} aria-pressed={answer === stage.options[i]}
          onClick={() => setAnswer(stage.options[i])}>{stage.options[i]}</button>)}
      </div>
      <p aria-live="polite">{answer && (answer === stage.options[0] ? "正解！　塀の向こうからは、こちらの姿も見えにくいね。" : "もう一度。塀の向こうに車がいるかもしれないね。")}</p>
    </div>
  )
}

function Alerts() {
  const [night, setNight] = useState(false)
  return (
    <div className={s.play}>
      <div className={s.notification}>
        <strong>{night ? "23:00" : "15:00"}</strong>
        <div aria-live="polite">{night ? "夜間は通知をお休み。朝のまとめに入ります。" : "地域のお知らせ　公園の近くで声かけの情報があります。"}</div>
      </div>
      <p>情報が届いた時刻を変えてみよう。</p>
      <div className={s.tools}>
        <button type="button" aria-pressed={!night} onClick={() => setNight(false)}>午後3時</button>
        <button type="button" aria-pressed={night} onClick={() => setNight(true)}>夜11時</button>
      </div>
      <small>架空の通知です。端末の通知設定は変わりません。</small>
    </div>
  )
}

export function FamilyTopics({ headlines }: { headlines: RouteHeadline[] }) {
  const [topic, setTopic] = useState(0)
  const item = headlines[topic]
  if (!item) return <Link href="/school-route-news" prefetch={false}>記事を選んで読む</Link>
  return (
    <div className={s.play}>
      <div className={s.tools}>
        {headlines.map(({ slug }, i) => (
          <button type="button" key={slug} aria-pressed={topic === i} onClick={() => setTopic(i)}>記事 {i + 1}</button>
        ))}
      </div>
      <div aria-live="polite">
        <p><Link href={`/school-route-news/${item.slug}`} prefetch={false}>{item.title}</Link></p>
        <p className={s.topic}>{item.advice ?? "いつもの道に、似たところはあるかな？"}</p>
      </div>
    </div>
  )
}

function Practice({ mode, headlines }: { mode: string; headlines: RouteHeadline[] }) {
  switch (mode) {
    case "ar": return <StreetPins />
    case "hunter": return <HunterTry />
    case "quiz": return <Quiz />
    case "news": return <FamilyTopics headlines={headlines} />
    case "alerts": return <Alerts />
    case "what-if": return <StreetExample />
    case "report-pdf": return <ReportPreview />
    default: return <MapPractice mode={mode} />
  }
}

export function LpFeatures({ headlines = [] }: { headlines?: RouteHeadline[] }) {
  const [feature, setFeature] = useState(LP_FEATURES[0])
  return (
    <section id="features" className={s.features}>
      <div className={s.book}>
        <h2 className="font-lp-display">家族で試せる、{LP_FEATURES.length}の機能。</h2>
        <p>気になる機能を選んで、見本を動かしてみてください。登録や送信はありません。</p>
        <p className={s.swipe}>左右にスクロールして機能を選べます。</p>
        <div className={s.explorer}>
          <div className={s.menu} role="group" aria-label="試す機能">
            {LP_FEATURES.map(item => (
              <button type="button" key={item.key} aria-pressed={item === feature} onClick={() => setFeature(item)}>
                {item.title}
              </button>
            ))}
          </div>
          <div className={s.sample} key={feature.key}>
            <h3 className="font-lp-display">{feature.kicker}</h3>
            <Practice mode={feature.key} headlines={headlines} />
            <details>
              <summary>実際のアプリでは？</summary>
              <p>{feature.description}</p>
              <Link href={feature.route} prefetch={false}>アプリで開く →</Link>
            </details>
          </div>
        </div>
      </div>
    </section>
  )
}
