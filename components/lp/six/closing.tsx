"use client"

import Image from "next/image"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { useLpAuthStatus } from "@/components/lp/use-lp-auth-status"
import { trackEvent } from "@/lib/analytics"
import { BRAND } from "@/lib/brand"
import { LP_CTA, LP_OPEN_APP } from "@/lib/lp-content"
import { LP_CLOSING } from "@/lib/lp-experience"
import { LP_SUPPORT, OFUSE_URL, SUPPORT_PATH } from "@/lib/lp-support"
import { Phrases } from "./title"
import { useInView } from "./use-in-view"
import s from "./closing.module.css"

/** ログイン済みの人には「無料ではじめる」ではなく、ヘッダーと同じ「アプリを開く」を出す */
function CtaButtons() {
  const status = useLpAuthStatus()
  if (status === "loading") return <span aria-hidden="true" className={s.waiting} />
  if (status === "authenticated") return <Link href={LP_OPEN_APP.href} className="lp-btn">{LP_OPEN_APP.label}</Link>
  return (
    <>
      <Link href={LP_CTA.primary.href} className="lp-btn">{LP_CTA.primary.label}</Link>
      <Link href={LP_CTA.secondary.href}>{LP_CTA.secondary.label}</Link>
    </>
  )
}

/** この紹介ページを、LINE やリンクでほかの家族に送る */
function ShareRow() {
  const [copied, setCopied] = useState(false)
  const [url, setUrl] = useState(`${BRAND.siteUrl}/lp`)
  useEffect(() => setUrl(`${window.location.origin}/lp`), [])

  const copy = async () => {
    trackEvent("lp_share", { by: "copy" })
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      // クリップボードを使えない環境では、選んでコピーできるように URL を見せる
      window.prompt(LP_CLOSING.copy, url)
    }
  }

  return (
    <div className={s.share}>
      <span>{LP_CLOSING.shareLead}</span>
      <a href={`https://line.me/R/share?text=${encodeURIComponent(`${LP_CLOSING.shareText}\n${url}`)}`} target="_blank" rel="noopener noreferrer" onClick={() => trackEvent("lp_share", { by: "line" })}>{LP_CLOSING.line}</a>
      <button type="button" onClick={copy}><span aria-live="polite">{copied ? LP_CLOSING.copied : LP_CLOSING.copy}</span></button>
    </div>
  )
}

/** 最後の呼びかけ。朝の「いってらっしゃい」と、夕方の「おかえり」の玄関がゆっくり入れ替わる */
export function LpClosing() {
  const box = useRef<HTMLElement>(null)
  const inView = useInView(box, 0.3)
  return (
    <section ref={box} id="closing" className={s.closing} data-in-view={inView}>
      <div className={s.morning}><Image src="/images/lp/six/door-morning.webp" alt="朝の玄関。黄色い帽子とランドセルの子どもが、手を振る家族に見送られて出かけていく" fill sizes="100vw" loading="lazy" /></div>
      <div className={s.home}><Image src="/images/lp/six/door-home.webp" alt="夕方の玄関。帰ってきた子どもの帽子とランドセル、脱いだばかりの靴" fill sizes="100vw" loading="lazy" /></div>
      <div className={s.shade} />
      <div className={`lp-wrap ${s.words}`}>
        <h2 className="lp-title"><Phrases parts={LP_CLOSING.title} breakAfter={0} /></h2>
        <p>{LP_CTA.sub}</p>
        <div className={s.actions}>
          <CtaButtons />
          <a href="#try">{LP_CLOSING.tryFirst}</a>
        </div>
        <ShareRow />
        {OFUSE_URL && <Link href={SUPPORT_PATH} className={s.support}>{LP_SUPPORT.link}</Link>}
      </div>
    </section>
  )
}
