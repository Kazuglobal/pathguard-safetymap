'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Pause, Play, RotateCcw, X } from 'lucide-react'
import {
  BUFFER, STORAGE_KEY, getWalks, readTrip, type Coord, type Path, type Trip, type Walk,
} from '@/lib/accidents/family'
import { total, type ReplayArea } from '@/lib/accidents/replay'
import styles from './family.module.css'

const MapSearch = dynamic(() => import('@/components/map/map-search'), { ssr: false })

interface EditorProps {
  area: ReplayArea
  place: string
  trip: Trip | null
  onLoad: (trip: Trip, paths: Path[]) => void
}

export function WalkEditor({ area, place, trip, onLoad }: EditorProps) {
  const [home, setHome] = useState<Coord | null>(trip?.home || null)
  const [via, setVia] = useState<Coord | undefined>()
  const [useVia, setUseVia] = useState(false)
  const [saved, setSaved] = useState<Trip | null>(null)
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const controller = useRef<AbortController | null>(null)

  useEffect(() => {
    try { setSaved(readTrip(localStorage.getItem(STORAGE_KEY))) } catch { /* Private browsing */ }
    return () => controller.current?.abort()
  }, [])

  async function find(t: Trip, save: boolean) {
    if (busy) return
    setBusy(true)
    setProblem('')
    const request = new AbortController()
    controller.current = request
    const timer = window.setTimeout(() => request.abort(), 16000)
    try {
      const [direct, viaPath] = await Promise.all([
        getWalks({ ...t, via: undefined }, request.signal),
        t.via ? getWalks(t, request.signal) : null,
      ])
      if (request.signal.aborted) return
      if (save) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(t)) } catch {
          setProblem('この端末には保存できません。保存を外してもう一度お試しください。')
          return
        }
      }
      onLoad(t, viaPath ? [direct[0], viaPath[0]] : direct)
    } catch {
      setProblem('徒歩経路が見つかりませんでした。出発地や経由地を変えてお試しください。')
    } finally { window.clearTimeout(timer); setBusy(false) }
  }

  return <>
    <h2>通学路をくらべる</h2>
    <p>目的地は <b>{place.split('　')[0]}</b> です。学校を変えるときは、先に地図で検索してください。</p>
    {saved && <div className={styles.row}>
      <button disabled={busy} onClick={() => find(saved, false)}>保存した通学路を開く<br/>{saved.name}</button>
      <button disabled={busy} onClick={() => {
        try { localStorage.removeItem(STORAGE_KEY); setSaved(null); setHome(null) }
        catch { setProblem('端末の保存設定をご確認ください。') }
      }}>保存を削除</button>
    </div>}
    <fieldset disabled={busy}>
      <legend>自宅・出発地</legend>
      <p>住所の検索と徒歩経路の計算には外部の地図サービスを使います。自宅の代わりに近くの公共施設も選べます。</p>
      <MapSearch map={null} inputLabel={trip && home ? '前回の出発地を使用中' : '出発地の住所・施設名を入力'}
        onEdit={() => setHome(null)} onPickPlace={setHome} />
      <label><input type="checkbox" checked={useVia} onChange={e => setUseVia(e.target.checked)} />経由地を指定して別の道と比較</label>
      {useVia && <MapSearch map={null} inputLabel="経由地の住所・施設名を入力"
        onEdit={() => setVia(undefined)} onPickPlace={setVia} />}
      <label><input type="checkbox" checked={saving} onChange={e => setSaving(e.target.checked)} />出発地と目的地・経由地をこの端末に保存</label>
      <p>保存すると同じブラウザを使う人も開けます。以前の保存は上書きされます。</p>
      <button className={styles.primary} disabled={!home || (useVia && !via)}
        onClick={() => home && find({ home, via: useVia ? via : undefined,
          destination: area, name: place.split('　')[0] }, saving)}>
        {busy ? '経路を検索中…' : '徒歩ルートを調べる'} <ArrowRight size={18}/>
      </button>
    </fieldset>
    {problem && <p role="alert">{problem}</p>}
    <p>Mapbox の徒歩経路候補です。学校が指定する通学路や実際に通れる道を保護者と確認してください。</p>
  </>
}

export interface Motion { meters: number; next: number; running: boolean; waiting: boolean }
export const initialMotion: Motion = { meters: 0, next: 0, running: false, waiting: false }

export function useMotion(walk: Walk | undefined) {
  const [motion, set] = useState(initialMotion)
  useEffect(() => {
    if (!walk || !motion.running) return
    if (motion.waiting) {
      const id = window.setTimeout(() => set(v => ({ ...v, waiting: false })), 2300)
      return () => clearTimeout(id)
    }
    let last = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      const delta = Math.min(120, now - last) * walk.meters / 17500
      last = now
      set(v => {
        if (!v.running || v.waiting) return v
        const meters = Math.min(v.meters + delta, walk.meters)
        const stop = walk.stops[v.next]
        if (stop && stop.at <= meters) {
          return { meters: stop.at, waiting: true, next: v.next + 1, running: true }
        }
        return { ...v, meters, running: meters < walk.meters }
      })
    }, 45)
    return () => clearInterval(id)
  }, [walk, motion.running, motion.waiting])
  return [motion, set] as const
}

interface PanelProps {
  walks: Walk[]
  route: number
  motion: Motion
  change: (m: Motion) => void
  choose: (id: number) => void
  edit: () => void
  exit: () => void
  via: boolean
  lesson: () => void
}

export function WalkPanel({ walks, route, motion, change, choose, edit, exit, via, lesson }: PanelProps) {
  const walk = walks[route]
  const event = motion.waiting ? walk.stops[motion.next - 1] : null
  const arrived = motion.meters >= walk.meters && !motion.waiting
  const next = walk.stops[motion.next]
  const news = event ? 'ここで確認 ・ ' + total(event.point.hours) + '件の記録' : arrived ? '目的地に到着' : ''
  return <section className={styles.walk} aria-label="通学路の比較">
    <div className={styles.row}>
      {walks.map((w, i) => <button key={i} aria-pressed={route === i} onClick={() => choose(i)}>
        <b>{via && i === 1 ? '経由地あり' : 'ルート' + (i+1)} ・ {Math.round(w.meters)}m</b>
        <span>{w.partial ? '範囲内のみ ' : ''}{w.count}件 / {w.stops.length}地点</span>
      </button>)}
      <button onClick={edit}>{walks.length === 1 ? '別の道を追加' : '経路を変更'}</button>
      <button aria-label="通学路を閉じる" onClick={exit}><X size={18}/></button>
    </div>
    <div className={styles.journey}>
      <button className={styles.primary} onClick={() => change(arrived ? { ...initialMotion, running: true } :
        { ...motion, running: !motion.running })}>
        {arrived ? <RotateCcw/> : motion.running ? <Pause/> : <Play/>}
        {arrived ? 'もう一度' : motion.running ? '一時停止' : '歩いてみる'}
      </button>
      <div>
        <strong>{news || '出発地から ' + Math.round(motion.meters) + 'm'}</strong>
        {/* 歩くあいだ変わり続ける距離は読み上げず、止まった地点と到着だけを知らせる */}
        <span className="sr-only" role="status">{news}</span>
        <progress max={walk.meters} value={motion.meters} aria-label="通学路の進み具合"/>
      </div>
      {event && <button onClick={lesson}>注意の例</button>}
      <button disabled={arrived} onClick={() => change({ running: false, meters: next?.at ?? walk.meters,
        next: motion.next + Number(!!next), waiting: !!next })}>{next ? '次の地点' : '到着へ'}</button>
    </div>
    <p>経路から約{BUFFER}m以内の全時間帯の記録。{walks.some(w => w.partial)
      ? '目的地の半径3kmを超える部分は未集計です。' : '記録が0件でも安全とは限りません。'}</p>
  </section>
}
