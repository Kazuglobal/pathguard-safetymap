"use client"

import Image from "next/image"
import { useCallback, useEffect, useRef, useState } from "react"
import { ExternalLink, Play, X } from "lucide-react"
import { trackEvent } from "@/lib/analytics"
import { LP_TRY, type TryAppKey } from "@/lib/lp-experience"
import { TOWN_PREFECTURES, accidentMapUrl } from "@/lib/lp-town"
import { buildRegionNewsUrl, type LpTownSelection } from "@/lib/user-region"
import { ChoiceTabs } from "./choice-tabs"
import { useLpHome } from "./home"
import { Phrases, atCommas } from "./title"
import s from "./try.module.css"

const IMAGES = "/images/lp/six"
/** これより狭い画面では、ページの中の小さな枠ではなく、画面いっぱいに開く */
const INLINE_QUERY = "(min-width: 821px)"
const PHONE_WIDTH = 390
/** 町を選んでいない人には、東京駅のある千代田区を見せる */
const SAMPLE_TOWN: LpTownSelection = { prefecture: "13", town: "13101" }
/** 登録やログインの画面。枠の中では Google や LINE のログインが CSP に止められるので、ページごと移す */
const ACCOUNT_PAGES = /^\/(login|register|forgot-password|reset-password|auth)(\/|\?|$)/
const WATCH_MS = 400

const urlOf = (key: TryAppKey, region: LpTownSelection): string => {
  const place = region.prefecture ? region : SAMPLE_TOWN
  if (key === "accidents") return `${accidentMapUrl(place.prefecture, place.town, "walk")}&view=map`
  if (key === "news") return buildRegionNewsUrl(TOWN_PREFECTURES.find(({ code }) => code === region.prefecture)?.name)
  return "/safety-quest/adventure"
}

/** 枠の中でいま開いている場所。ほかのサイトへ移っていて読めないときは null */
const placeOf = (frame: HTMLIFrameElement | null): string | null => {
  try {
    const location = frame?.contentWindow?.location
    return location ? location.pathname + location.search : null
  } catch {
    return null
  }
}

/** 登録なしで使える本物の画面を、紹介ページの中でそのまま動かす。押すまでは読み込まない */
export function LpTryApp() {
  const { region } = useLpHome()
  const [key, setKey] = useState<TryAppKey>(LP_TRY.apps[0].key)
  /** 動かしている画面。始めたときの行き先のまま動かす(途中で町の読み込みが終わっても、開き直さない) */
  const [running, setRunning] = useState<{ by: "inline" | "full"; src: string } | null>(null)
  const [loaded, setLoaded] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const phone = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const play = useRef<HTMLButtonElement>(null)
  const stopButton = useRef<HTMLButtonElement>(null)
  const app = LP_TRY.apps.find((item) => item.key === key) ?? LP_TRY.apps[0]
  const src = urlOf(app.key, region)

  const close = useCallback(() => { setRunning(null); setLoaded(false) }, [])
  const choose = (next: string) => {
    trackEvent("lp_try_choose", { app: next })
    close()
    setKey(next as TryAppKey)
  }
  const start = () => {
    trackEvent("lp_try_start", { app: app.key })
    setLoaded(false)
    setRunning({ by: window.matchMedia?.(INLINE_QUERY).matches ? "inline" : "full", src })
  }
  /** 「止める」ボタンは消えるので、フォーカスを「ここで動かす」へ戻す */
  const stop = () => {
    close()
    requestAnimationFrame(() => play.current?.focus({ preventScroll: true }))
  }

  // 枠の中で動かす: 中の画面は幅 390px のスマホとして動かし、枠の大きさに合わせて縮める
  useEffect(() => {
    const element = phone.current
    if (running?.by !== "inline" || !element) return
    // 押したボタンは消えるので、キーボードの人が迷わないように「止める」へ移す
    stopButton.current?.focus({ preventScroll: true })
    const fit = () => element.style.setProperty("--scale", String(element.clientWidth / PHONE_WIDTH))
    fit()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [running])

  // 画面いっぱいで動かす: その間は、うしろの紹介ページを動かさない
  useEffect(() => {
    if (running?.by !== "full") return
    const element = dialog.current
    if (!element?.showModal) { window.location.assign(running.src); return }
    element.showModal()
    const { overflow } = document.documentElement.style
    document.documentElement.style.overflow = "hidden"
    return () => { document.documentElement.style.overflow = overflow; if (element.open) element.close() }
  }, [running])

  // 中の画面がログインへ進んだら、ページごとその画面へ移す(中の移動は読み込みの合図が出ないことがあるので、場所を見ておく)
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      const place = placeOf(frame.current)
      if (!place || !ACCOUNT_PAGES.test(place)) return
      clearInterval(timer)
      // 先に閉じておく。「戻る」で帰ってきたとき、ブラウザーは最後の状態をそのまま出すので、枠の中にログイン画面が残る
      close()
      window.location.assign(place)
    }, WATCH_MS)
    return () => clearInterval(timer)
  }, [running, close])

  const screen = running && <iframe ref={frame} src={running.src} title={`PathGuardian ${app.label}`} data-loaded={loaded} onLoad={() => setLoaded(true)} />
  const waiting = running && !loaded && <p className={s.wait} role="status">{LP_TRY.loading}</p>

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
        {running?.by === "inline" ? (
          <>{screen}{waiting}</>
        ) : (
          <button ref={play} type="button" className={s.play} onClick={start}>
            <span><Play aria-hidden="true" fill="currentColor" /></span>
            {LP_TRY.play}
          </button>
        )}
      </div>
      {running?.by === "inline" && <button ref={stopButton} type="button" className={s.stop} onClick={stop}><X aria-hidden="true" />{LP_TRY.stop}</button>}

      <dialog ref={dialog} className={s.full} aria-label={app.label} onClose={close} onCancel={close}>
        {running?.by === "full" && (
          <>
            <div className={s.bar}>
              <b>{app.label}</b>
              <button type="button" onClick={close}><X aria-hidden="true" />{LP_TRY.back}</button>
            </div>
            <div className={s.view}>{screen}{waiting}</div>
          </>
        )}
      </dialog>
    </div>
  )
}
