"use client"

import Image from "next/image"
import { useCallback, useEffect, useRef, useState } from "react"
import { ExternalLink, Play, X } from "lucide-react"
import { trackEvent } from "@/lib/analytics"
import { LP_TRY, type TryAppKey } from "@/lib/lp-experience"
import { accidentMapUrl } from "@/lib/lp-town"
import { buildRegionNewsUrl } from "@/lib/user-region"
import { ChoiceTabs } from "./choice-tabs"
import { useLpHome } from "./home"
import { Phrases, atCommas } from "./title"
import s from "./try.module.css"

const IMAGES = "/images/lp/six"
/** これより狭い画面では、ページの中の小さな枠ではなく、画面いっぱいに開く */
const INLINE_QUERY = "(min-width: 821px)"
const PHONE_WIDTH = 390
/** 町を選んでいない人には、東京駅のある千代田区を見せる */
const SAMPLE_TOWN = { prefecture: "13", town: "13101" } as const

/** 登録なしで使える本物の画面を、紹介ページの中でそのまま動かす。押すまでは読み込まない */
export function LpTryApp() {
  const { region, hours } = useLpHome()
  const [key, setKey] = useState<TryAppKey>(LP_TRY.apps[0].key)
  const [open, setOpen] = useState<"inline" | "full" | null>(null)
  const [loaded, setLoaded] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const phone = useRef<HTMLDivElement>(null)
  const play = useRef<HTMLButtonElement>(null)
  const app = LP_TRY.apps.find((item) => item.key === key) ?? LP_TRY.apps[0]

  const place = region.prefecture ? region : SAMPLE_TOWN
  const src = {
    adventure: app.src,
    accidents: `${accidentMapUrl(place.prefecture, place.town, "walk")}&view=map`,
    news: buildRegionNewsUrl(hours?.name),
  }[app.key]

  const close = useCallback(() => { setOpen(null); setLoaded(false) }, [])
  const choose = (next: string) => {
    trackEvent("lp_try_choose", { app: next })
    close()
    setKey(next as TryAppKey)
  }
  /** 「止める」ボタンは消えるので、フォーカスを「ここで動かす」へ戻す */
  const stop = () => {
    close()
    requestAnimationFrame(() => play.current?.focus({ preventScroll: true }))
  }
  const start = () => {
    trackEvent("lp_try_start", { app: app.key })
    setLoaded(false)
    setOpen(window.matchMedia?.(INLINE_QUERY).matches ? "inline" : "full")
  }

  // 中の画面は幅 390px のスマホとして動かし、枠の大きさに合わせて縮める
  useEffect(() => {
    const element = phone.current
    if (open !== "inline" || !element) return
    const fit = () => element.style.setProperty("--scale", String(element.clientWidth / PHONE_WIDTH))
    fit()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [open])

  // 画面いっぱいで動かしている間は、うしろの紹介ページを動かさない
  useEffect(() => {
    if (open !== "full") return
    const element = dialog.current
    if (!element?.showModal) { window.location.assign(src); return }
    element.showModal()
    const { overflow } = document.documentElement.style
    document.documentElement.style.overflow = "hidden"
    return () => { document.documentElement.style.overflow = overflow; if (element.open) element.close() }
  }, [open, src])

  const frame = <iframe key={src} src={src} title={`PathGuardian ${app.label}`} data-loaded={loaded} onLoad={() => setLoaded(true)} />

  return (
    <div id="try" className={s.try}>
      <div className={s.words}>
        <h2 className="lp-title"><Phrases parts={LP_TRY.title} breakAfter={0} /></h2>
        <p>{LP_TRY.body}</p>
        <ChoiceTabs label="動かす画面を選ぶ" options={LP_TRY.apps} value={app.key} onChange={choose} />
        <div className={s.about} aria-live="polite">
          <h3><Phrases parts={atCommas(app.lead)} /></h3>
          <p>{app.body}</p>
        </div>
        <div className={s.links}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${IMAGES}/qr-${app.key}.svg`} width={104} height={104} alt={`${app.label}をスマホで開くQRコード`} loading="lazy" />
          <div>
            <b>{LP_TRY.qr}</b>
            <a href={src} target="_blank" rel="noopener" onClick={() => trackEvent("lp_try_open", { app: app.key })}>{LP_TRY.open}<ExternalLink aria-hidden="true" /></a>
          </div>
        </div>
      </div>

      <div ref={phone} className={s.phone}>
        <Image key={app.key} src={`${IMAGES}/try-${app.key}.webp`} width={780} height={1688} alt={app.alt} loading="lazy" />
        {open === "inline" && frame}
        {open === "inline" && !loaded && <p className={s.wait} role="status">{LP_TRY.loading}</p>}
        {open !== "inline" && (
          <button ref={play} type="button" className={s.play} onClick={start}>
            <span><Play aria-hidden="true" fill="currentColor" /></span>
            {LP_TRY.play}
          </button>
        )}
      </div>
      {open === "inline" && <button type="button" className={s.stop} onClick={stop}><X aria-hidden="true" />{LP_TRY.stop}</button>}

      <dialog ref={dialog} className={s.full} aria-label={app.label} onClose={close} onCancel={close}>
        {open === "full" && (
          <>
            <div className={s.bar}>
              <b>{app.label}</b>
              <button type="button" onClick={close}><X aria-hidden="true" />{LP_TRY.back}</button>
            </div>
            <div className={s.view}>
              {frame}
              {!loaded && <p className={s.wait} role="status">{LP_TRY.loading}</p>}
            </div>
          </>
        )}
      </dialog>
    </div>
  )
}
