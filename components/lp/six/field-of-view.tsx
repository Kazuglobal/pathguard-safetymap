"use client"

import Image from "next/image"
import { useEffect, useRef, useState } from "react"
import { LP_VIEW } from "@/lib/lp-experience"
import { ChoiceTabs } from "./choice-tabs"
import { LayerPhoto } from "./layer-photo"
import { Phrases } from "./title"
import { useInView } from "./use-in-view"
import s from "./scenes.module.css"

type Eye = "adult" | "child"
const EYES = [{ key: "adult", label: LP_VIEW.adult.label }, { key: "child", label: LP_VIEW.child.label }] as const
/** 画面に入ってから6歳の見え方に切り替えるまで。まず大人の見え方を見てもらう */
const SWITCH_DELAY_MS = 900

/** 大人の角度を全体としたときの、枠の外の余白(片側・%) */
const margin = (child: number, adult: number) => `${(((1 - child / adult) / 2) * 100).toFixed(1)}%`
const CHILD_FRAME = {
  "--side": margin(LP_VIEW.child.horizontal, LP_VIEW.adult.horizontal),
  "--top": margin(LP_VIEW.child.vertical, LP_VIEW.adult.vertical),
} as React.CSSProperties

function Street({ hidden = false }: { hidden?: boolean }) {
  return (
    <>
      <Image src="/images/lp/six/road.webp" width={1536} height={1024} alt={hidden ? "" : "交差点の景色。左から赤い車が近づいている"} loading="lazy" />
      <LayerPhoto name="car" width={900} height={475} loading="lazy" className={s.panoCar} />
    </>
  )
}

/** 大人と6歳の視野の広さを、同じ道の写真で比べる */
export function LpFieldOfView() {
  const [eye, setEye] = useState<Eye>("adult")
  const touched = useRef(false)
  const pano = useRef<HTMLDivElement>(null)
  const inView = useInView(pano, 0.6)
  const shown = LP_VIEW[eye]

  useEffect(() => {
    if (!inView || touched.current) return
    const timer = setTimeout(() => { touched.current = true; setEye("child") }, SWITCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [inView])

  return (
    <section id="view" className={s.section}>
      <div className={`lp-wrap ${s.head}`}>
        <h2 className="lp-title"><Phrases parts={LP_VIEW.title} breakAfter={0} /></h2>
        <div>
          <p>{LP_VIEW.body}</p>
          <ChoiceTabs label="見え方を切り替える" options={EYES} value={eye} onChange={(key) => { touched.current = true; setEye(key as Eye) }} />
        </div>
      </div>
      <div ref={pano} className={s.pano} data-eye={eye} style={eye === "child" ? CHILD_FRAME : undefined}>
        <div className={s.panoOff} aria-hidden="true"><Street hidden /></div>
        <div className={s.panoIn}><Street /></div>
        <div className={s.frame} aria-hidden="true">
          <span>上下 約{shown.vertical}度</span>
          <span>左右 約{shown.horizontal}度</span>
        </div>
      </div>
      <div className={`lp-wrap ${s.caption}`}>
        <p aria-live="polite">{shown.note}</p>
        <small>角度の出典: <a href={LP_VIEW.source.href} target="_blank" rel="noopener noreferrer">{LP_VIEW.source.label}</a>。{LP_VIEW.source.note}</small>
      </div>
    </section>
  )
}
