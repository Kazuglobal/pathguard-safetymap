'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChartNoAxesColumn, ChevronLeft, ChevronRight, CircleHelp, Clock3, MapPin, Pause, Play, X } from 'lucide-react'
import { BrandLogo } from '@/components/brand/brand-logo'
import {
  RADII, hourCounts, matchesReplayArea, nextHour, total,
  type ReplayArea, type ReplayPoint, type ReplayResponse,
} from '@/lib/accidents/replay'
import SourceNotices from './source-notices'
import DataCredit from './data-credit'
import styles from './replay.module.css'

const ReplayMap = dynamic(() => import('./replay-map'), { ssr: false })
const MapSearch = dynamic(() => import('@/components/map/map-search'), { ssr: false })
const EMPTY: ReplayPoint[] = []
const speeds = [1, 2, 0.5]
const firstArea: ReplayArea = { latitude: 35.8623, longitude: 139.9715, radius: 1000 }
const formatRadius = (m: number) => m >= 1000 ? `${m / 1000} km` : `${m} m`

function Timeline({ counts, hour, onSeek, playing, onToggle, speed, onSpeed }: {
  counts: number[]
  hour: number | null
  onSeek: (hour: number | null) => void
  playing: boolean
  onToggle: () => void
  speed: number
  onSpeed: () => void
}) {
  const max = Math.max(...counts)
  const onlyHour = counts.filter(Boolean).length === 1
  const step = (delta: number) => onSeek(((hour ?? (delta > 0 ? -1 : 0)) + delta + 24) % 24)
  return <section aria-label="時間帯別の事故件数" className={styles.timeline}>
    <div className={styles.now}>
      <span>{hour === null ? '全時間帯' : <>{String(hour).padStart(2, '0')}<small>時台</small></>}</span>
      <strong>{hour === null ? total(counts) : counts[hour]} 件</strong>
    </div>
    <div className={styles.transport}>
      <button aria-label="1時間前" onClick={() => step(-1)}><ChevronLeft /></button>
      <button className={styles.play} aria-label={playing ? '一時停止' : '再生'}
        disabled={onlyHour && hour !== null && counts[hour] > 0} onClick={onToggle}>
        {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      </button>
      <button aria-label="1時間後" onClick={() => step(1)}><ChevronRight /></button>
    </div>
    <div className={styles.bars} role="group" aria-label="棒を選んで時間を指定">
      {counts.map((n, h) => <button key={h} aria-pressed={h === hour}
        title={`${h}時台　${n}件`} aria-label={`${h}時台、${n}件`} onClick={() => onSeek(h)}>
        <span style={{ height: `${(n / max) * 100}%` }} />
        {(h % 3 === 0 || h === 23) && <small>{h}時</small>}
      </button>)}
    </div>
    <div className={styles.options}>
      <button disabled={onlyHour} onClick={onSpeed} aria-label={`再生速度 ${speed}倍、押して変更`}>{speed}×</button>
      <button onClick={() => onSeek(null)} aria-pressed={hour === null}>全時間帯</button>
    </div>
  </section>
}

export default function AccidentReplay() {
  const [area, setArea] = useState(firstArea)
  const [place, setPlace] = useState('柏駅')
  const [result, setResult] = useState<ReplayResponse | 'error' | null>(null)
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [hour, setHour] = useState<number | null>(null)
  const [selected, setSelected] = useState<ReplayPoint | null>(null)
  const help = useRef<HTMLDialogElement>(null)
  const data = result && result !== 'error' && result.status === 'ready' ? result : null
  const points = data?.points ?? EMPTY
  const counts = useMemo(() => hourCounts(points), [points])
  const years = data?.metadata.years

  useEffect(() => {
    const abort = new AbortController()
    const params = new URLSearchParams({
      latitude: String(area.latitude), longitude: String(area.longitude), radius: String(area.radius),
    })
    async function load() {
      const response = await fetch('/api/accidents/replay?' + params, { signal: abort.signal })
      if (!response.ok) throw new Error()
      const next: ReplayResponse = await response.json()
      if (abort.signal.aborted) return
      if (next.status === 'ready') {
        if (!matchesReplayArea(next, area)) throw new Error()
        const buckets = hourCounts(next.points)
        const peak = buckets.indexOf(Math.max(...buckets))
        const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches && buckets.filter(Boolean).length > 1
        setHour(animate ? peak : null)
        setPlaying(animate)
      }
      setResult(next)
    }
    load().catch(() => { if (!abort.signal.aborted) setResult('error') })
    return () => abort.abort()
  }, [area])

  useEffect(() => {
    if (!playing || !ready) return
    const timer = window.setInterval(() => setHour(h => nextHour(counts, h)), 1600 / speed)
    return () => clearInterval(timer)
  }, [playing, ready, speed, counts])

  function search(next: ReplayArea, label = place) {
    setPlaying(false)
    setSelected(null)
    setResult(null)
    setPlace(label)
    setArea(next)
  }

  function seek(value: number | null) {
    setSelected(null)
    setPlaying(false)
    setHour(value)
  }

  const inspect = useCallback((point: ReplayPoint) => {
    setPlaying(false)
    setSelected(point)
  }, [])

  const notice = !result ? '周辺の事故を集計中…'
    : result === 'error' ? '事故データを読み込めませんでした。'
    : result.status === 'preparing' ? 'データの公開準備中です。'
    : result.status === 'tooDense' ? '地点が多すぎます。半径を小さくしてください。'
    : !points.length ? 'この範囲には表示できる事故地点がありません。' : null

  return <main className={styles.page}>
    <header className={styles.header}>
      <Link href="/landing" aria-label="PathGuardian のホーム"><BrandLogo size="compact" /></Link>
      <h1>交通事故マップ</h1>
      <Link href="/accidents" className={styles.back}><ChartNoAxesColumn size={18} />地域別ランキング</Link>
      <button onClick={() => { setPlaying(false); help.current?.showModal() }} aria-label="使い方とデータについて">
        <CircleHelp size={20} /><span>使い方</span>
      </button>
    </header>
    <div className={styles.stage}>
      <section aria-label="調べる場所" className={styles.search}>
        <div className={styles.searchBox}>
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
        <div className={styles.summary}>
          <div className={styles.place}>
            <MapPin aria-hidden size={18} /><span title={place}>{place}</span>
            {data && points.length > 0 && <strong>計 {total(counts).toLocaleString()} 件</strong>}
          </div>
          <p>{years && <>{Math.min(...years)}〜{Math.max(...years)}年 ・ </>}場所を特定できた事故のみ</p>
        </div>
      </section>
      <div className={styles.map}>
        <ReplayMap area={area} points={points} hour={hour} selected={selected} onSelect={inspect} onReady={setReady} />
        {selected && data && <aside className={styles.detail} aria-label="選択した地点">
          <button aria-label="地点の詳細を閉じる" onClick={() => setSelected(null)}><X size={20} /></button>
          <strong>{selected.kind === 'road' ? '道路区間' : '交差点'}の事故</strong>
          <p>{hour !== null && `${hour}時台 ${selected.hours[hour]}件 ／ `}全時間帯 {total(selected.hours)}件</p>
          <Link href={`/accidents/locations/${encodeURIComponent(selected.id)}?version=${encodeURIComponent(data.metadata.version)}`}>
            この地点の詳細を見る <ChevronRight size={15} />
          </Link>
        </aside>}
      </div>
    </div>
    <div className={styles.deck}>
      {notice ? <div className={styles.message} role="status">
        {notice}
        {result === 'error' && <button onClick={() => search({ ...area })}>再試行</button>}
        {data && !points.length && area.radius < 3000 &&
          <button onClick={() => search({ ...area, radius: 3000 })}>3 kmに広げる</button>}
      </div> : <>
        <div className={styles.legend}>
          <span><i />{hour === null ? '全時間帯の事故地点' : '選択中の時間帯'}</span>
          {hour !== null && <span><i />その他の時間帯</span>}
          <span><Clock3 size={15} />1時間ごとの事故件数</span>
        </div>
        <Timeline counts={counts} hour={hour} playing={playing} speed={speed}
          onSeek={seek} onSpeed={() => setSpeed(speeds[(speeds.indexOf(speed) + 1) % speeds.length])}
          onToggle={() => {
            setSelected(null)
            if (hour === null || counts.filter(Boolean).length === 1) setHour(nextHour(counts, null))
            setPlaying(!playing && counts.filter(Boolean).length > 1)
          }} />
      </>}
    </div>
    <dialog ref={help} aria-labelledby="replay-help" className={styles.dialog}>
      <button aria-label="説明を閉じる" onClick={() => help.current?.close()}><X /></button>
      <h2 id="replay-help">地図の見方</h2>
      <p>住所や学校名を入力して候補を選ぶと、緑のピンを中心に点線の円の内側を調べます。地図を動かしても検索範囲は変わりません。</p>
      <p>複数年の事故を日本時間の1時間ごとにまとめています。自動再生は件数が最も多い時間帯から始まり、表示できる事故のある時間帯を順にたどります。</p>
      <p>棒を押すとその時間で止まり、地図の丸を押すと地点の件数を確認できます。オレンジの丸が大きいほど件数が多いことを表します。</p>
      <h2>データについて</h2>
      <p>警察庁の交通事故オープンデータを加工し、交差点や道路を特定できた事故だけを集計しています。丸の位置と半径の判定には交差点・道路の代表点を使います。表示がない場所でも事故が起きている場合があります。</p>
      {data?.metadata.reconciliation && <p>全国の原本 {data.metadata.reconciliation.uniqueRecords.toLocaleString()} 件のうち、地点を特定できた {data.metadata.reconciliation.assigned.toLocaleString()} 件が対象です。</p>}
      {data && <SourceNotices sources={data.metadata.sources} version={data.metadata.version} />}
      <DataCredit />
      <Link className="underline" href="/accidents">地域別ランキングを見る</Link>
    </dialog>
  </main>
}
