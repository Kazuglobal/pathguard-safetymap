import { ChartNoAxesColumn, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react'
import { PERIODS, accidentFacts, positionLabel, total, type Period, type ReplayArea, type ReplayPoint, type ReplaySpot } from '@/lib/accidents/replay'
import styles from './replay.module.css'

export const STOP_MS = 5000

export interface Tour {
  index: number
  playing: boolean
}

interface Props {
  /** いまの条件で数えた件数 */
  point: ReplayPoint
  spot: ReplaySpot
  area: ReplayArea
  period: Period
  hour: number | null
  tour: Tour | null
  length: number
  onTour: (state: Tour) => void
  onClose: () => void
  onDetail: () => void
  lesson: () => void
}

export default function ReplayStop({ point, spot, area, period, hour, tour, length, onTour, onClose, onDetail, lesson }: Props) {
  const peak = point.hours.indexOf(Math.max(...point.hours))
  const isLast = tour && tour.index === length - 1
  const { name, range } = PERIODS.find(p => p.id === period)!
  const label = period === 'all' ? '全時間帯' : name + ' ' + range
  return <section className={styles.stop} aria-label={tour ? '地点ガイド' : '選択した地点'}>
    <div className={styles.stopInfo} aria-live="polite" aria-atomic>
      {tour && <span className={styles.number}>{tour.index + 1}<small> / {length}</small></span>}
      <div>
        <strong>{point.title}<span>{positionLabel(area, point)}</span></strong>
        {spot.place ? <p>{label} <b>{total(point.hours).toLocaleString()}件</b>　{hour !== null ? `${hour}時台 ${point.hours[hour]}件` :
          `最多 ${peak}時台 ${point.hours[peak]}件`}</p> : <p><b>1件</b>　{accidentFacts(spot.records[0])}</p>}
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
    {spot.place && <button className={styles.lessonButton} onClick={onDetail}><ChartNoAxesColumn size={16} aria-hidden />くわしく見る</button>}
    <button className={styles.close} aria-label={tour ? '地点ガイドを閉じる' : '地点の詳細を閉じる'} onClick={onClose}><X size={20} /></button>
    {tour?.playing && <i key={tour.index} style={{ animationDuration: STOP_MS + 'ms' }} aria-hidden />}
  </section>
}
