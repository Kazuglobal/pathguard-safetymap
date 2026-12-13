"use client"

import Image from "next/image"
import Link from "next/link"
import { useId, useState } from "react"
import { CarFront, CircleAlert } from "lucide-react"
import { BRAND } from "@/lib/brand"
import styles from "./lp-street.module.css"

export type RouteHeadline = { slug: string; title: string; date: string; advice?: string }

const layers = [
  { label: "通学路", text: "緑の線が通学路です。曲がり角に、どんな記録があるでしょう？" },
  { label: "事故の記録", text: "赤い車のピンは、交差点で起きた事故の記録です。" },
  { label: "地域の報告", text: "オレンジのピンは、近所の人がヒヤリとした場所です。角の手前にも報告があります。" },
] as const

const scenes = [
  { label: "いつも", image: "street", text: "右の塀と、足もとの白い線を覚えてね。もし災害が起きたら、どう変わるかな？" },
  { label: "地震", image: "quake", text: "塀にひびが入り、道にかけらが落ちているね。" },
  { label: "台風", image: "storm", text: "道に枝や葉が散らばって、大きな水たまりができたね。" },
  { label: "火災", image: "fire", text: "向かいの家の屋根と塀に、黒く焦げたあとがあるね。" },
  { label: "浸水", image: "street", text: "水の深さを変えて、白い線や塀がどこまで隠れるか見てみよう。" },
] as const

function MapExample() {
  const [layer, setLayer] = useState<typeof layers[number]>(layers[0])
  return (
    <div className={styles.chapter}>
      <div className={styles.panel}>
        <Image src="/images/lp/street/town.webp" width={1200} height={660} unoptimized
          alt="上から見た交差点。緑の通学路が塀の前で右に曲がっている" />
        {layer.label === "事故の記録" && <CarFront className={styles.pin} aria-hidden="true" />}
        {layer.label === "地域の報告" && <>
          <CircleAlert className={styles.pin} data-kind="report" aria-hidden="true" />
          <CircleAlert className={styles.pin} data-kind="report" aria-hidden="true" />
        </>}
      </div>
      <div>
        <h3>地図に、みんなの気づきを重ねよう。</h3>
        <div className={styles.selection} role="group" aria-label="地図に表示する情報">
          {layers.map(item => (
            <button type="button" key={item.label} aria-pressed={layer === item} onClick={() => setLayer(item)}>
              {item.label}
            </button>
          ))}
        </div>
        <p aria-live="polite">{layer.text}</p>
        <small className={styles.note}>この地図と記録は、体験用の見本です。</small>
      </div>
    </div>
  )
}

export function StreetExample() {
  const depthId = useId()
  const [scene, setScene] = useState<typeof scenes[number]>(scenes[0])
  const [depth, setDepth] = useState(50)
  const flood = scene.label === "浸水"
  return (
    <div className={styles.chapter}>
      <div className={styles.panel}>
        <Image src={`/images/lp/street/${scene.image}.webp`} width={1080} height={960}
          alt={scene.label + "の通学路のイメージ"} unoptimized />
        <span className={styles.caption}>{scene.label}</span>
        {flood && depth > 0 && (
          <div aria-hidden="true" className={styles.waterLine} style={{ top: `${88 - depth * 0.42}%` }}>
            <span>{depth} cm</span>
          </div>
        )}
      </div>
      <div>
        <h3>いつもの道、もしものときは？</h3>
        <div className={styles.selection} role="group" aria-label="通学路の景色">
          {scenes.map(item => (
            <button type="button" key={item.label} aria-pressed={scene === item} onClick={() => setScene(item)}>
              {item.label}
            </button>
          ))}
        </div>
        {flood && <>
          <label className={styles.depth} htmlFor={depthId}>水の深さ <span>{depth} cm</span></label>
          <input id={depthId} type="range" min={0} max={150} step={10} value={depth}
            aria-valuetext={depth + "センチメートル"} className={styles.slider}
            onChange={event => setDepth(event.target.valueAsNumber)} />
        </>}
        <p aria-live="polite">{scene.text}</p>
        <small className={styles.note}>災害後の景色と水位は説明用のイメージです。実際の被害や浸水の予測ではありません。</small>
      </div>
    </div>
  )
}

export function LpRouteLab({ headlines }: { headlines: RouteHeadline[] }) {
  return (
    <section className={styles.lab} id="route-lab" aria-labelledby="route-lab-title">
      <header>
        <h2 id="route-lab-title">地図で見る、いつもの道。</h2>
      </header>
      <MapExample />
      <StreetExample />
      <div className={styles.headlines} id="route-news">
        <h3>{BRAND.news}</h3>
        {headlines.map(({ slug, title, date, advice }) => (
          <article key={slug}>
            <Link href={`/school-route-news/${slug}`} prefetch={false}>
              <time dateTime={date}>{date.replaceAll("-", ".")}</time>
              {title}
            </Link>
            {advice && <details name="news-advice">
              <summary>親子で話すヒント</summary>
              <p>{advice}</p>
            </details>}
          </article>
        ))}
        <Link href="/school-route-news" prefetch={false}>ニュースをもっと見る →</Link>
      </div>
    </section>
  )
}
