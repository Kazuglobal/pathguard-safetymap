"use client"

import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react"
import Link from "next/link"
import { MoveHorizontal, Sunrise, Sunset } from "lucide-react"
import { useLocalSafetyAlerts } from "@/hooks/use-local-safety-alerts"
import { trackEvent } from "@/lib/analytics"
import { LP_SIGNUP } from "@/lib/lp-content"
import { LP_TOWN } from "@/lib/lp-experience"
import {
  CHILD_HOURS,
  NATIONAL_HOURS,
  TOWN_PREFECTURES,
  TOWN_YEARS,
  accidentMapPlace,
  accidentMapUrl,
  busiestPairs,
  capitalOf,
  childHourAt,
  childHoursPercent,
  countText,
  higherHour,
  hourName,
  pairName,
  sum,
  townView,
  type TownView,
  type Traveler,
} from "@/lib/lp-town"
import { clockText, sunElevation, sunTimes } from "@/lib/sun"
import { buildRegionNewsUrl } from "@/lib/user-region"
import { ChoiceTabs } from "./choice-tabs"
import { useLpHome } from "./home"
import { Phrases } from "./title"
import { useDrag } from "./use-drag"
import { useInView } from "./use-in-view"
import { useNear } from "./use-near"
import { useReducedMotion } from "./use-reduced-motion"
import s from "./town.module.css"

const DAY_MINUTES = 1440
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const TICKS = [0, 6, 12, 18, 24] as const
/** 表示が始まるまでの仮の日付。サーバーとブラウザで同じ絵にする */
const BEFORE_MOUNT = new Date("2026-03-20T03:00:00Z")
const SWEEP_FROM = 5 * 60
const SWEEP_MS = 2600
const MOVE_MS = 900
const ALERT_HOURS = 24 * 30
/** 町を選んでいないときに、空の明るさと日の出・日の入りを出す場所 */
const DEFAULT_SKY = "東京"

const centerOf = (hour: number) => hour * 60 + 30
const keep = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/** 太陽の高さから、空の明るさと太陽・月の位置を決める */
function skyStyle(minutes: number, elevation: number): React.CSSProperties {
  const night = Math.min(minutes, DAY_MINUTES - minutes) / 360
  return {
    "--x": (minutes / DAY_MINUTES) * 100,
    "--sun-y": 58 - elevation * (elevation < 0 ? 1.2 : 0.62),
    "--moon-y": 14 + 14 * night,
    "--day": keep((elevation + 2) / 14, 0, 1),
    "--glow": keep((elevation + 10) / 8, 0, 1) * keep((16 - elevation) / 12, 0, 1),
    "--dark": keep((-elevation - 3) / 6, 0, 1),
    "--sun": keep((elevation + 6) / 5, 0, 1),
  } as React.CSSProperties
}

/** 選んだ町の言葉で「多い時間」を言っていないときの、わけの説明 */
function asideText({ aside, place, claim }: TownView, subject: string): string {
  if (!aside) return ""
  const years = `${TOWN_YEARS.count}年間`
  if (aside.total === 0) return `${aside.name}では、${subject}の記録が${years}で0件でした。グラフは${place}ぜんたいです。`
  if (aside.why === "tiny") return `${aside.name}の${subject}は${years}で${countText(aside.total)}と少ないので、グラフも${place}ぜんたいです。`
  const reason = aside.why === "few" ? "件数が少なく、多い時間をはっきり言えない" : "同じくらい多い時間がいくつもあり、はっきり言えない"
  return `グラフは${aside.name}の${years}の${countText(aside.total)}です。${reason}ので、${claim.place}ぜんたいで見ています。`
}

/** 「うちの町は、何時が多い？」太陽を動かすと、その時間の件数と、今日の空の明るさが分かる */
export function LpTown() {
  const { region, chooseRegion, hours, hoursStatus, retryHours } = useLpHome()
  const [traveler, setTraveler] = useState<Traveler>("walk")
  const [minutes, setMinutes] = useState(() => centerOf(higherHour(NATIONAL_HOURS.walk, busiestPairs(NATIONAL_HOURS.walk)[0])))
  const [today, setToday] = useState<Date | null>(null)
  const [touched, setTouched] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const plot = useRef<HTMLDivElement>(null)
  const frame = useRef(0)
  const swept = useRef(false)
  const inView = useInView(stage, 0.5)
  const near = useNear(stage)
  const reduced = useReducedMotion()

  const view = useMemo(() => townView(region, hours, traveler), [region, hours, traveler])
  const most = Math.max(1, ...view.counts)
  const hour = Math.min(23, Math.floor(minutes / 60))
  const point = capitalOf(region.prefecture)
  const sun = today ? sunTimes(today, point) : null
  const elevation = sunElevation(today ?? BEFORE_MOUNT, minutes, point)
  const band = childHourAt(hour)
  const prefectureName = TOWN_PREFECTURES.find(({ code }) => code === region.prefecture)?.name
  const skyPlace = prefectureName ?? DEFAULT_SKY
  const mapPlace = accidentMapPlace(region, hours)

  // 一度近づいたら、グラフが画面から外れても情報を出したままにする(文はグラフの下にある)
  const { alerts } = useLocalSafetyAlerts({ prefecture: prefectureName, limitHours: ALERT_HOURS, enabled: prefectureName !== undefined && near })
  const newest = alerts.find((alert) => alert.category !== "other" && !Number.isNaN(Date.parse(alert.occurred_at)))

  useEffect(() => setToday(new Date()), [])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const glide = useCallback((from: number, to: number, duration: number) => {
    cancelAnimationFrame(frame.current)
    if (reduced) { setMinutes(to); return }
    const start = performance.now()
    const move = (now: number) => {
      const progress = keep((now - start) / duration, 0, 1)
      setMinutes(from + (to - from) * (1 - Math.pow(1 - progress, 3)))
      if (progress < 1) frame.current = requestAnimationFrame(move)
    }
    frame.current = requestAnimationFrame(move)
  }, [reduced])

  // はじめて画面に入ったとき、朝から1日を進めて、いちばん多い時間で止める
  const peakAt = centerOf(higherHour(view.claim.counts, view.claim.starts[0]))
  useEffect(() => {
    if (!inView || swept.current) return
    swept.current = true
    glide(SWEEP_FROM, peakAt, SWEEP_MS)
  }, [inView, glide, peakAt])

  // 町や移動のしかたを変えたら、その町でいちばん多い時間へ動かす
  const current = useRef(minutes)
  current.current = minutes
  useEffect(() => {
    if (swept.current) glide(current.current, peakAt, MOVE_MS)
  }, [view, glide, peakAt])

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const rect = plot.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return
    cancelAnimationFrame(frame.current)
    swept.current = true
    if (!touched) { setTouched(true); trackEvent("lp_town_sun") }
    setMinutes(keep(((event.clientX - rect.left) / rect.width) * DAY_MINUTES, 0, DAY_MINUTES - 1))
  }

  const dragging = useDrag(drag)

  const choosePrefecture = (prefecture: string) => {
    // どこを選んだかは送らない(学年と組み合わせると、家庭の手がかりになる)
    if (prefecture) trackEvent("lp_town_prefecture")
    chooseRegion({ prefecture, town: "" })
  }
  const chooseTown = (town: string) => {
    if (town) trackEvent("lp_town_choose")
    chooseRegion({ ...region, town })
  }

  const starts = [...view.claim.starts].sort((a, b) => a - b)
  const travelerName = LP_TOWN.travelers.find((item) => item.key === traveler) ?? LP_TOWN.travelers[0]
  const loading = hoursStatus === "loading"
  const towns = hours?.code === region.prefecture ? hours.towns : []

  return (
    <section id="town" className={s.section}>
      <div className={`lp-wrap ${s.head}`}>
        <div>
          <h2 className="lp-title"><Phrases parts={LP_TOWN.title} breakAfter={0} /></h2>
          <p>{LP_TOWN.body}</p>
        </div>
        <div className={s.controls}>
          <label>
            <span>都道府県</span>
            <select value={region.prefecture} onChange={(event) => choosePrefecture(event.target.value)}>
              <option value="">全国</option>
              {TOWN_PREFECTURES.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <label>
            <span>市区町村</span>
            <select value={towns.length > 0 ? region.town : ""} disabled={towns.length === 0} onChange={(event) => chooseTown(event.target.value)}>
              <option value="">{region.prefecture ? "すべて" : "先に都道府県を選ぶ"}</option>
              {towns.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <ChoiceTabs label="移動のしかたを選ぶ" options={LP_TOWN.travelers} value={traveler} onChange={(key) => { trackEvent("lp_town_traveler", { traveler: key }); setTraveler(key as Traveler) }} />
        </div>
      </div>

      <div
        ref={stage}
        className={s.stage}
        data-loading={loading}
        style={skyStyle(minutes, elevation)}
        {...dragging}
      >
        <i className={s.day} />
        <i className={s.glow} />
        <i className={s.stars} />
        <div ref={plot} className={s.plot}>
          <i className={s.sun} />
          <i className={s.moon} />
          <div className={s.bars} aria-hidden="true">
            {HOURS.map((at) => (
              <span key={at} data-active={at === hour}><i style={{ "--h": view.counts[at] / most } as React.CSSProperties} /></span>
            ))}
          </div>
          <input
            type="range"
            className={s.range}
            min={0}
            max={23}
            step={1}
            value={hour}
            aria-label="時刻を選ぶ"
            aria-valuetext={`${hourName(hour)}、${countText(view.counts[hour])}`}
            onChange={(event) => { cancelAnimationFrame(frame.current); swept.current = true; setTouched(true); setMinutes(centerOf(Number(event.target.value))) }}
          />
          <p className={s.readout} aria-hidden="true" style={{ "--bar": view.counts[hour] / most, "--at": ((hour + 0.5) / 24) * 100 } as React.CSSProperties}>
            <span>{hourName(hour)}</span>
            <b>{countText(view.counts[hour]).slice(0, -1)}<small>件</small></b>
          </p>
        </div>
        <p className={s.hint} data-hidden={touched} aria-hidden="true"><MoveHorizontal />{LP_TOWN.hint}</p>
      </div>

      <div className={s.ground}>
        <div className={s.axis} aria-hidden="true">
          <div className={s.ticks}>{TICKS.map((tick) => <span key={tick} style={{ left: `${(tick / 24) * 100}%` }}>{tick}時</span>)}</div>
          <div className={s.bands}>
            {sun && <small>{skyPlace}の今日</small>}
            {CHILD_HOURS.map((item) => (
              <span key={item.key} data-active={band?.key === item.key} style={{ gridColumn: `${item.from + 1} / ${item.to + 2}` }}>
                {"short" in item ? <><em>{item.label}</em><b>{item.short}</b></> : item.label}
              </span>
            ))}
          </div>
          <div className={s.light}>
            {sun && <i style={{ left: `${(sun.sunrise / DAY_MINUTES) * 100}%`, right: `${100 - (sun.sunset / DAY_MINUTES) * 100}%` }} />}
          </div>
          <div className={s.sunTimes}>
            {sun && <>
              <span style={{ left: `${(sun.sunrise / DAY_MINUTES) * 100}%` }}><Sunrise />{clockText(sun.sunrise)}</span>
              <span style={{ left: `${(sun.sunset / DAY_MINUTES) * 100}%` }}><Sunset />{clockText(sun.sunset)}</span>
            </>}
          </div>
        </div>

        <div className={`lp-wrap ${s.answer}`}>
          <div>
            {/* 町を選んでも主な文が変わらないことがあるので、町の説明までを、変わったら読み上げる範囲に入れる */}
            <div aria-live="polite">
              <p className={s.lead}>
                {view.claim.place}で、{travelerName.subject}が{starts.length === 1 && "いちばん"}多いのは、
                {starts.map((start, index) => <Fragment key={start}>{index > 0 && "と"}<strong>{pairName(start)}</strong></Fragment>)}。
              </p>
              {view.aside && <p>{asideText(view, travelerName.subject)}</p>}
            </div>
            <p>{view.claim.place}の{TOWN_YEARS.count}年間の{countText(sum(view.claim.counts))}のうち、{childHoursPercent(view.claim.counts)}%が、登校・下校・学童の帰りの時間に起きています。</p>
            <p className={s.hour}>
              <b>{hourName(hour)}</b>
              {band?.note}
              {sun && centerOf(hour) < sun.sunrise && `今日の${skyPlace}の日の出は${clockText(sun.sunrise)}。まだ日が出ていません。`}
              {sun && centerOf(hour) > sun.sunset && `今日の${skyPlace}の日の入りは${clockText(sun.sunset)}。もう日が沈んでいます。`}
            </p>
            {newest && prefectureName && (
              <p className={s.alerts}>
                AIが公表情報から集めている声かけ・不審者の情報。{prefectureName}のいちばん新しい記録は、{new Date(newest.occurred_at).toLocaleDateString("ja-JP", { month: "long", day: "numeric", timeZone: "Asia/Tokyo" })}{newest.city && `・${newest.city}`}です。
                <Link href={buildRegionNewsUrl(prefectureName)} prefetch={false}>{LP_TOWN.news}</Link>
              </p>
            )}
            {hoursStatus === "error" && <p role="alert">この都道府県の件数を読み込めませんでした。<button type="button" onClick={retryHours}>もう一度読み込む</button></p>}
          </div>
          <div className={s.actions}>
            <Link href={accidentMapUrl(region.prefecture, region.town, traveler)} prefetch={false} className="lp-btn lp-btn-light" onClick={() => trackEvent("lp_town_map")}>
              {mapPlace ? `${mapPlace}${LP_TOWN.map}` : LP_TOWN.mapNational}
            </Link>
            <small>{LP_TOWN.mapNote}</small>
            <Link href={LP_SIGNUP.href} className={s.signup}>{LP_TOWN.signup}</Link>
          </div>
        </div>

        <div className={`lp-wrap ${s.notes}`}>
          <details>
            <summary>時間ごとの件数を、表で見る</summary>
            <table>
              <caption>{view.place}の時間ごとの件数({TOWN_YEARS.first}〜{TOWN_YEARS.last}年の合計)</caption>
              <thead><tr><th scope="col">時間</th>{LP_TOWN.travelers.map((item) => <th key={item.key} scope="col">{item.label}</th>)}</tr></thead>
              <tbody>
                {HOURS.map((at) => (
                  <tr key={at}><th scope="row">{at}時台</th>{LP_TOWN.travelers.map((item) => <td key={item.key}>{countText(view.table[item.key][at]).slice(0, -1)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </details>
          <small>{LP_TOWN.source}</small>
        </div>
      </div>
    </section>
  )
}
