'use client'

import { useRef, type PointerEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, Sunrise, Sun, Sunset, Clock3 } from 'lucide-react'
import { countsWeekdaysOnly } from '@/lib/accidents/places'
import { PERIODS, inPeriod, total, type Period } from '@/lib/accidents/replay'
import styles from './replay.module.css'

const icons = { all: Clock3, morning: Sunrise, afternoon: Sun, evening: Sunset }
const speeds = [1, 2, 0.5]

interface Props {
  onDay: () => void
  kid: boolean
  children?: ReactNode
  /** 棒グラフの24本。登校・下校を見ているときは、平日だけの件数 */
  counts: number[]
  totals: Record<Period, number>
  period: Period
  hour: number | null
  playing: boolean
  speed: number
  onPeriod: (id: Period) => void
  onSeek: (hour: number | null) => void
  onToggle: () => void
  onSpeed: (speed: number) => void
}

export default function ReplayPlayer({ counts, totals, period, hour, playing, speed, onPeriod, onSeek, onToggle, onSpeed, children, kid, onDay }: Props) {
  const max = Math.max(1, ...counts)
  const periodHours = counts.map((_, h) => h).filter(h => inPeriod(h, period))
  const active = periodHours.filter(h => counts[h] > 0)
  const periodTotal = total(periodHours.map(h => counts[h]))
  const { name } = PERIODS.find(p => p.id === period)!
  const weekdays = countsWeekdaysOnly(period)
  const canPlay = playing || active.length > 1 || (active.length === 1 && active[0] !== hour)
  const step = (delta: number) => {
    const i = hour === null ? (delta > 0 ? -1 : 0) : periodHours.indexOf(hour)
    onSeek(periodHours[(i + delta + periodHours.length) % periodHours.length])
  }

  // Capture the drag across all 24 bars so a finger needn't land exactly on a narrow column.
  const last = useRef<number | null>(null)
  function scrub(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const h = Math.max(0, Math.min(23, Math.floor(24 * (event.clientX - left) / width)))
    if (last.current !== h) onSeek(h)
    last.current = h
  }

  return <section aria-label="時間帯別の事故件数">
    <div className={styles.periods} role="group" aria-label="時間帯を比較">
      {PERIODS.map(({ id, name, range }, index) => {
        const label = kid ? ['ぜんぶ', 'いき', 'かえり', 'ゆうがた'][index] : name
        const n = totals[id]
        const Icon = icons[id]
        return <button key={id} aria-pressed={id === period} aria-label={`${label}、${range}、${n}件`}
          onClick={() => onPeriod(id)}>
          <Icon size={19} aria-hidden />
          {/* 幅のせまいスマホでは、「平日」と時間のあいだで折り返す */}
          <span>{label}<small>{range.replace('平日', '平日 ').split(' ').map(part => <em key={part}>{part}</em>)}</small></span>
          <strong>{n.toLocaleString()}<small>件</small></strong>
        </button>
      })}
    </div>
    {children ?? <div className={styles.timeline}>
      <div className={styles.now}>
        <span>{hour === null ? (period === 'all' ? '累計' : name + '計') :
          <>{String(hour).padStart(2, '0')}<small>時台</small></>}</span>
        <strong>{weekdays && <small>平日 </small>}{(hour === null ? periodTotal : counts[hour]).toLocaleString()} 件</strong>
      </div>
      <div className={styles.transport}>
        <button aria-label="1時間前" onClick={() => step(-1)}><ChevronLeft /></button>
        <button className={styles.play} aria-label={playing ? '一時停止' : '再生'} disabled={!canPlay} onClick={onToggle}>
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <button aria-label="1時間後" onClick={() => step(1)}><ChevronRight /></button>
      </div>
      <div className={styles.bars} role="group" aria-label="棒を押すか左右になぞって時間を指定"
        onPointerDown={e => {
          if (e.button !== 0 || !e.isPrimary) return
          last.current = null
          e.currentTarget.setPointerCapture(e.pointerId)
          scrub(e)
        }}
        onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e) }}>
        {hour !== null && <i aria-hidden style={{ transform: `translateX(${hour * 100}%)` }} />}
        {counts.map((n, h) => <button key={h} aria-pressed={h === hour} data-in-period={inPeriod(h, period)}
          title={`${weekdays ? '平日の' : ''}${h}時台　${n}件`} aria-label={`${weekdays ? '平日の' : ''}${h}時台、${n}件`} onClick={() => onSeek(h)}>
          <span style={{ height: `${(n / max) * 100}%` }} />
          {(h % 3 === 0 || h === 23) && <small>{h}時</small>}
        </button>)}
      </div>
      <div className={styles.options}>
        <button onClick={onDay} aria-label="朝6時から24時間を再生">朝から</button>
        <button disabled={active.length < 2} onClick={() => onSpeed(speeds[(speeds.indexOf(speed) + 1) % speeds.length])}
          aria-label={`再生速度 ${speed}倍、押して変更`}>{speed}×</button>
        <button onClick={() => onPeriod('all')} aria-pressed={period === 'all' && hour === null}>全時間帯</button>
      </div>
    </div>}
  </section>
}
