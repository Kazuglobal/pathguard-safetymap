import Link from 'next/link'
import { ArrowUpRight, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react'
import type { Participant } from '@/lib/accidents/query'
import { PERIODS, positionLabel, total, type Period, type ReplayArea, type ReplayPoint } from '@/lib/accidents/replay'
import styles from './replay.module.css'

export const STOP_MS = 5000

export interface Tour {
  index: number
  playing: boolean
}

interface Props {
  point: ReplayPoint
  area: ReplayArea
  participant: Participant
  period: Period
  hour: number | null
  version: string
  tour: Tour | null
  length: number
  onTour: (state: Tour) => void
  onClose: () => void
  lesson: () => void
}

export default function ReplayStop({ point, area, participant, period, hour, version, tour, length, onTour, onClose, lesson }: Props) {
  const peak = point.hours.indexOf(Math.max(...point.hours))
  const isLast = tour && tour.index === length - 1
  const filter = PERIODS.find(p => p.id === period)!
  const query = new URLSearchParams({ version, participant, time: period })
  const label = period === 'all' ? '全時間帯' : filter.name + ' ' + filter.range
  return <section className={styles.stop} aria-label={tour ? '地点ガイド' : '選択した地点'}>
    <div className={styles.stopInfo} aria-live="polite" aria-atomic>
      {tour && <span className={styles.number}>{tour.index + 1}<small> / {length}</small></span>}
      <div>
        <strong>{point.kind === 'road' ? '道路区間' : '交差点'}<span>{positionLabel(area, point)}</span></strong>
        <p>{label} <b>{total(point.hours)}件</b>　{hour !== null ? `${hour}時台 ${point.hours[hour]}件` :
          `最多 ${peak}時台 ${point.hours[peak]}件`}</p>
      </div>
    </div>
    {tour && length > 1 && <div className={styles.transport}>
      <button disabled={tour.index === 0} aria-label="前の地点" onClick={() => onTour({ index: tour.index - 1, playing: false })}><ChevronLeft /></button>
      <button className={styles.play} aria-label={isLast ? '最初の地点から再生' : tour.playing ? '地点ガイドを一時停止' : '地点ガイドを再生'}
        onClick={() => onTour({ index: isLast ? 0 : tour.index, playing: !tour.playing })}>
        {isLast ? <RotateCcw /> : tour.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      </button>
      <button disabled={!!isLast} aria-label="次の地点" onClick={() => onTour({ index: tour.index + 1, playing: false })}><ChevronRight /></button>
    </div>}
    <button className={styles.lessonButton} onClick={lesson}>注意の例</button>
    <Link href={`/accidents/locations/${encodeURIComponent(point.id)}?${query}`} target="_blank" rel="noopener noreferrer"
      onClick={() => { if (tour) onTour({ ...tour, playing: false }) }}>
      地点の詳細 <ArrowUpRight size={16} /><span className="sr-only">新しいタブで開く</span>
    </Link>
    <button className={styles.close} aria-label={tour ? '地点ガイドを閉じる' : '地点の詳細を閉じる'} onClick={onClose}><X size={20} /></button>
    {tour?.playing && <i key={tour.index} style={{ animationDuration: STOP_MS + 'ms' }} aria-hidden />}
  </section>
}
