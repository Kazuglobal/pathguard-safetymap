"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Download, RefreshCw, Share2 } from "lucide-react"
import { Lupe } from "@/components/brand/lupe"
import { trackEvent } from "@/lib/analytics"
import { LP_CARD, LP_TONIGHT } from "@/lib/lp-experience"
import { gradeOf } from "@/lib/lp-kid"
import { pairsName, townView } from "@/lib/lp-town"
import { CARD_HEIGHT, CARD_WIDTH, drawPromiseCard, type CardArt, type PromiseCard } from "./card-drawing"
import { useLpHome } from "./home"
import { Phrases } from "./title"
import { useNear } from "./use-near"
import s from "./card.module.css"

const FILE_NAME = "uchi-no-yakusoku.png"
const NO_ART: CardArt = { lupe: null, qr: null, mincho: "serif" }

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const image = new window.Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = src
  })

/** 画面に出しているルペの SVG を、そのまま画像にする */
const lupeSource = (box: HTMLElement | null): string | null => {
  const svg = box?.querySelector("svg")?.cloneNode(true) as SVGElement | undefined
  if (!svg) return null
  svg.removeAttribute("style")
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg")
  svg.setAttribute("width", "464")
  svg.setAttribute("height", "464")
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.outerHTML)}`
}

/** 体験で選んだ学年と町から、うちの約束カードを1枚つくる。保存や、家族への共有ができる */
export function LpPromiseCard() {
  const { grade, region, hours } = useLpHome()
  const [index, setIndex] = useState(0)
  const [art, setArt] = useState<CardArt>(NO_ART)
  const [notice, setNotice] = useState("")
  /** 描いたカード。canvas のままではなく写真として出し、アプリの中のブラウザーでも長押しで保存できるようにする */
  const [picture, setPicture] = useState<string | null>(null)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const section = useRef<HTMLElement>(null)
  const lupe = useRef<HTMLDivElement>(null)
  const near = useNear(section)

  const kid = gradeOf(grade)
  const view = useMemo(() => townView(region, hours, "walk"), [region, hours])
  const card = useMemo<PromiseCard>(() => ({
    title: LP_CARD.name,
    eyeLabel: `${kid.label}の目の高さ`,
    eyeCm: kid.eye,
    peakLabel: `${view.claim.place}で、歩いている人の事故が多い時間`,
    peak: pairsName(view.claim.starts),
    source: LP_CARD.source,
    promises: LP_CARD.promises,
    question: LP_TONIGHT.questions[index],
    footer: LP_CARD.footer,
  }), [kid, view, index])

  // 書体とルペと QR コードをそろえる(近づくまで読まない)
  useEffect(() => {
    if (!near) return
    let active = true
    const box = lupe.current
    const family = box ? getComputedStyle(box).getPropertyValue("--font-lp-mincho").trim() : ""
    const source = lupeSource(box)
    Promise.all([
      family ? document.fonts?.load(`700 76px ${family}`, LP_CARD.name).catch(() => undefined) : undefined,
      source ? loadImage(source) : null,
      loadImage("/images/lp/six/qr-lp.svg"),
    ]).then(([, lupeImage, qr]) => {
      if (active) setArt({ lupe: lupeImage, qr, mincho: family || "serif" })
    })
    return () => { active = false }
  }, [near])

  useEffect(() => {
    if (!near) return
    const paper = canvas.current ?? Object.assign(document.createElement("canvas"), { width: CARD_WIDTH, height: CARD_HEIGHT })
    canvas.current = paper
    const context = paper.getContext("2d")
    if (!context) return
    try {
      drawPromiseCard(context, card, art)
      setPicture(paper.toDataURL("image/png"))
    } catch {
      // 絵を取り出せない端末では、カードを出さないだけにする(ページ全体を止めない)
      setPicture(null)
    }
  }, [near, card, art])

  const toFile = useCallback(
    () =>
      new Promise<File | null>((resolve) => {
        if (!canvas.current) { resolve(null); return }
        canvas.current.toBlob((blob) => resolve(blob ? new File([blob], FILE_NAME, { type: "image/png" }) : null), "image/png")
      }),
    [],
  )

  const save = async () => {
    trackEvent("lp_card_save")
    const file = await toFile()
    if (!file) { setNotice(LP_CARD.failed); return }
    const url = URL.createObjectURL(file)
    const link = document.createElement("a")
    link.href = url
    link.download = FILE_NAME
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    setNotice(LP_CARD.saved)
  }

  const share = async () => {
    trackEvent("lp_card_share")
    const text = `${LP_CARD.message}\n${card.question}`
    const url = `${window.location.origin}/lp`
    const file = await toFile()
    try {
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text}\n${url}` })
        return
      }
      if (navigator.share) {
        await navigator.share({ text, url })
        return
      }
      window.open(`https://line.me/R/share?text=${encodeURIComponent(`${text}\n${url}`)}`, "_blank", "noopener")
    } catch (error) {
      // 共有の画面を閉じただけのときは、何も言わない
      if (!(error instanceof DOMException && error.name === "AbortError")) setNotice(LP_CARD.failed)
    }
  }

  return (
    <section ref={section} id="card" className={s.section}>
      <div className={`lp-wrap ${s.row}`}>
        <div className={s.words}>
          <h2 className="lp-title"><Phrases parts={LP_CARD.title} breakAfter={0} /></h2>
          <p>{LP_CARD.body}</p>
          <div className={s.question}>
            <span>{LP_TONIGHT.lead}</span>
            <p aria-live="polite">{LP_TONIGHT.questions[index]}</p>
            <button type="button" onClick={() => { trackEvent("lp_card_question"); setIndex((index + 1) % LP_TONIGHT.questions.length) }}><RefreshCw aria-hidden="true" />{LP_TONIGHT.next}</button>
          </div>
          <div className={s.actions}>
            <button type="button" className="lp-btn" onClick={share}><Share2 aria-hidden="true" />{LP_CARD.share}</button>
            <button type="button" className="lp-btn lp-btn-light" onClick={save}><Download aria-hidden="true" />{LP_CARD.save}</button>
          </div>
          <p role="status" className={s.notice}>{notice}</p>
        </div>
        <div className={s.fridge}>
          <div className={s.paper}>
            {picture
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={picture} width={CARD_WIDTH} height={CARD_HEIGHT} alt={`${card.title}。${card.eyeLabel}は約${card.eyeCm}cm。${card.peakLabel}は${card.peak}。約束は、${card.promises.join("、")}。今夜の質問は${card.question}`} />
              : <div className={s.blank} />}
            <i /><i />
          </div>
          <div ref={lupe} className={s.lupe} aria-hidden="true"><Lupe size="md" mood="cheer" decorative /></div>
        </div>
      </div>
    </section>
  )
}
