'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bike, ChartNoAxesColumn, CircleHelp, Footprints, MapPin, MapPinned, Route, X } from 'lucide-react'
import { BrandLogo } from '@/components/brand/brand-logo'
import type { Participant } from '@/lib/accidents/query'
import {
  PERIODS, RADII, hourCounts, inPeriod, matchesReplayArea, nextHour, participantPoints, periodPoints, total, tourStops,
  type Period, type ReplayArea, type ReplayPoint, type ReplayRecord, type ReplayResponse,
} from '@/lib/accidents/replay'
import ReplayPlayer from './replay-player'
import ReplayStop, { STOP_MS, type Tour } from './replay-stop'
import SourceNotices from './source-notices'
import DataCredit from './data-credit'
import styles from './replay.module.css'

const ReplayMap = dynamic(() => import('./replay-map'), { ssr: false })
const MapSearch = dynamic(() => import('@/components/map/map-search'), { ssr: false })
const EMPTY: ReplayRecord[] = []
const firstArea: ReplayArea = { latitude: 35.8623, longitude: 139.9715, radius: 1000 }
const formatRadius = (m: number) => m >= 1000 ? `${m / 1000} km` : `${m} m`
const participants = [
  { id: 'all', label: 'すべて', icon: MapPinned },
  { id: 'pedestrian', label: '歩行者', icon: Footprints },
  { id: 'bicycle', label: '自転車', icon: Bike },
] as const

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function AccidentReplay() {
  const [area, setArea] = useState(firstArea)
  const [place, setPlace] = useState('柏駅')
  const [result, setResult] = useState<ReplayResponse | 'error' | null>(null)
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [hour, setHour] = useState<number | null>(null)
  const [period, setPeriod] = useState<Period>('all')
  const [participant, setParticipant] = useState<Participant>('all')
  const [selected, setSelected] = useState<ReplayPoint | null>(null)
  const [tour, setTour] = useState<Tour | null>(null)
  const help = useRef<HTMLDialogElement>(null)
  const guideButton = useRef<HTMLButtonElement>(null)
  const data = result && result !== 'error' && result.status === 'ready' ? result : null
  const records = data?.points ?? EMPTY
  const filtered = useMemo(() => participantPoints(records, participant), [records, participant])
  const points = useMemo(() => periodPoints(filtered, period), [filtered, period])
  const counts = useMemo(() => hourCounts(filtered), [filtered])
  const playbackCounts = useMemo(() => hourCounts(points), [points])
  const stops = useMemo(() => tourStops(points, area), [points, area])
  const scope = period === 'all' ? '全時間帯' : PERIODS.find(p => p.id === period)?.name
  const focus = tour ? stops[tour.index] : selected
  const years = data?.metadata.years

  useEffect(() => {
    const abort = new AbortController()
    const params = new URLSearchParams({
      latitude: String(area.latitude), longitude: String(area.longitude), radius: String(area.radius),
    })
    async function load() {
      const request = () => fetch('/api/accidents/replay?' + params, { signal: abort.signal })
      let response = await request()
      if (response.status === 503 && !abort.signal.aborted) {
        await new Promise(resolve => setTimeout(resolve, 600))
        if (abort.signal.aborted) return
        response = await request()
      }
      if (!response.ok) throw new Error()
      const next: ReplayResponse = await response.json()
      if (abort.signal.aborted) return
      if (next.status === 'ready' && !matchesReplayArea(next, area)) throw new Error()
      setResult(next)
    }
    load().catch(() => { if (!abort.signal.aborted) setResult('error') })
    return () => abort.abort()
  }, [area])

  // Start a new search at its busiest hour. Changing a filter leaves the summary visible.
  const lastPlayed = useRef<ReplayResponse | null>(null)
  useEffect(() => {
    if (!data || lastPlayed.current === data) return
    lastPlayed.current = data
    if (!reducedMotion() && playbackCounts.filter(Boolean).length > 1 && !help.current?.open) {
      setHour(playbackCounts.indexOf(Math.max(...playbackCounts)))
      setPlaying(true)
    }
  }, [data, playbackCounts])

  useEffect(() => {
    if (!playing || !ready) return
    const timer = window.setInterval(() => setHour(h => nextHour(playbackCounts, h)), 1600 / speed)
    return () => clearInterval(timer)
  }, [playing, ready, speed, playbackCounts])

  useEffect(() => {
    if (!tour?.playing || !ready) return
    const index = tour.index + 1
    const timer = window.setTimeout(() => setTour({ index, playing: index < stops.length - 1 }), STOP_MS)
    return () => clearTimeout(timer)
  }, [tour, ready, stops.length])

  const pause = useCallback(() => {
    setPlaying(false)
    setTour(current => current?.playing ? { ...current, playing: false } : current)
  }, [])

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) pause() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [pause])

  function seek(value: number | null) {
    setTour(null)
    setSelected(null)
    setPlaying(false)
    if (value !== null && !inPeriod(value, period)) setPeriod('all')
    setHour(value)
  }

  function search(next: ReplayArea, label = place) {
    seek(null)
    setResult(null)
    setPlace(label)
    setArea(next)
  }

  const inspect = useCallback((point: ReplayPoint) => {
    setPlaying(false)
    setTour(null)
    setSelected(point)
  }, [])

  const notice = !result ? '周辺の事故を集計中…'
    : result === 'error' ? '事故データを読み込めませんでした。'
    : result.status === 'preparing' ? 'データの公開準備中です。'
    : result.status === 'tooDense' ? '地点が多すぎます。半径を小さくしてください。'
    : !records.length ? 'この範囲には表示できる事故地点がありません。'
    : !filtered.length ? 'この条件に当てはまる事故地点は見つかりませんでした。' : null
  const noPeriod = !notice && !points.length

  return <main className={styles.page} onKeyDown={e => {
    if (e.key === 'Escape' && !help.current?.open && focus) {
      setTour(null)
      setSelected(null)
      guideButton.current?.focus()
    }
  }}>
    <header className={styles.header}>
      <Link href="/landing" aria-label="PathGuardian のホーム"><BrandLogo size="compact" /></Link>
      <h1>交通事故マップ</h1>
      <Link href="/accidents" className={styles.back}><ChartNoAxesColumn size={18} />地域別ランキング</Link>
      <button onClick={() => { pause(); help.current?.showModal() }} aria-label="使い方とデータについて">
        <CircleHelp size={20} /><span>使い方</span>
      </button>
    </header>
    <div className={styles.stage}>
      <section aria-label="調べる場所" className={styles.search}>
        <div className={styles.searchBox} onFocus={pause}>
          <MapSearch map={null} inputClassName="h-12 rounded-xl text-base" onPickPlace={([lng, lat], label) =>
            search({ ...area, latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) }, label)} />
        </div>
        <div className={styles.radius} role="group" aria-label="検索半径">
          <span>半径</span>
          {RADII.map(radius => <button key={radius} aria-pressed={area.radius === radius}
            onClick={() => { if (area.radius !== radius) search({ ...area, radius }) }}>
            {formatRadius(radius)}
          </button>)}
        </div>
        <div className={styles.participants} role="group" aria-label="事故に関係した人">
          {participants.map(({ id, label, icon: Icon }) => <button key={id} aria-pressed={participant === id}
            onClick={() => { seek(null); setParticipant(id) }}><Icon size={17} aria-hidden />{label}</button>)}
        </div>
        <div className={styles.summary}>
          <div className={styles.place}>
            <MapPin aria-hidden size={18} /><span title={place}>{place.split('　')[0]}</span>
            {filtered.length > 0 && <strong><small>全時間帯 </small><span>計 {total(counts).toLocaleString()} 件</span></strong>}
          </div>
          <p>{years && <>{Math.min(...years)}〜{Math.max(...years)}年・</>}全年齢・場所を特定できた事故のみ</p>
        </div>
        <button ref={guideButton} className={styles.guide} disabled={!stops.length || !ready}
          onClick={() => {
            if (tour) { setTour(null); return }
            seek(null)
            setTour({ index: 0, playing: stops.length > 1 && !reducedMotion() })
          }}>
          {tour ? <><X size={18} />ガイドを終了</> :
            <><Route size={18} />地点を巡る<small aria-hidden>{scope}</small></>}
        </button>
      </section>
      <div className={styles.map}>
        <ReplayMap area={area} points={points} hour={hour} selected={focus}
          touring={!!tour} onSelect={inspect} onReady={setReady} onInteract={pause} />
        {noPeriod && <div className={styles.none} role="status">この時間帯の該当地点はありません
          <button onClick={() => { seek(null); setPeriod('all') }}>全時間帯に戻す</button>
        </div>}
        {!notice && !noPeriod && !focus && <div className={styles.legend}>
          <span><i />{hour === null ? scope : `${hour}時台`}</span>
          {hour !== null && <span><i />その他の時間帯</span>}
        </div>}
      </div>
    </div>
    <div className={styles.deck}>
      {notice ? <div className={styles.message} role="status">
        {notice}
        {result === 'error' && <button onClick={() => search({ ...area })}>再試行</button>}
        {data && !!records.length && !filtered.length &&
          <button onClick={() => { seek(null); setParticipant('all') }}>すべてに戻す</button>}
        {data && !filtered.length && area.radius < 3000 &&
          <button onClick={() => search({ ...area, radius: 3000 })}>3 kmに広げる</button>}
      </div> : focus && data ?
        <ReplayStop point={focus} area={area} participant={participant} period={period} hour={hour}
          version={data.metadata.version} tour={tour} length={stops.length} onTour={setTour}
          onClose={() => { setTour(null); setSelected(null); guideButton.current?.focus() }} /> :
        <ReplayPlayer counts={counts} period={period} hour={hour} playing={playing} speed={speed}
          onPeriod={id => { seek(null); setPeriod(id) }} onSeek={seek} onSpeed={setSpeed}
          onToggle={() => {
            const multiple = playbackCounts.filter(Boolean).length > 1
            if (hour === null || !multiple) setHour(nextHour(playbackCounts, null))
            setPlaying(!playing && multiple)
          }} />}
    </div>
    <dialog ref={help} aria-labelledby="replay-help" className={styles.dialog}>
      <button aria-label="説明を閉じる" onClick={() => help.current?.close()}><X /></button>
      <h2 id="replay-help">地図の見方</h2>
      <p>住所や学校名を入力して候補を選ぶと、緑のピンを中心に点線の円の内側を調べます。地図を動かしても検索範囲は変わりません。</p>
      <p>「登校」は7時台と8時台、「下校」は14〜16時台、「夕方」は17時台と18時台です。曜日を問わず全年齢の事故を数えています。歩行者と自転車の両方が関わる事故は、どちらの条件にも該当し、「すべて」では1件と数えます。</p>
      <p>日本時間で1時間ごとに集計し、件数が最も多い時間帯から該当のある時間を順に再生します。棒グラフをなぞると好きな時間で止められます。オレンジの丸が大きいほど件数が多いことを表します。</p>
      <p>「地点を巡る」では、選択中の時間帯全体で件数の多い地点を最大5か所、同数なら中心に近い順に表示します。距離は緑のピンからの直線距離です。</p>
      <h2>データについて</h2>
      <p>警察庁の交通事故オープンデータを加工し、交差点や道路を特定できた事故だけを集計しています。丸の位置と半径の判定には交差点・道路の代表点を使います。表示がない場所でも事故が起きている場合があります。</p>
      {data?.metadata.reconciliation && <p>全国の原本 {data.metadata.reconciliation.uniqueRecords.toLocaleString()} 件のうち、地点を特定できた {data.metadata.reconciliation.assigned.toLocaleString()} 件が対象です。</p>}
      {data && <SourceNotices sources={data.metadata.sources} version={data.metadata.version} />}
      <DataCredit />
      <Link className="underline" href="/accidents">地域別ランキングを見る</Link>
    </dialog>
  </main>
}
