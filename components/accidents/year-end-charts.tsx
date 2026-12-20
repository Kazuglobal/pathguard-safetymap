'use client'

import { useState } from 'react'
import { periods, seasons, type Period } from '@/lib/accidents/year-end'
import styles from './year-end-map.module.css'

export const averages = new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const counts = new Intl.NumberFormat('ja-JP')
export const limits = [-20, -10, 0, 10, 20]

export function tone(change: number) {
  const index = limits.findIndex(limit => change < limit)
  return styles['tone' + (index === -1 ? limits.length : index)]
}

export function DailyChart({ daily, usualMean, period }: { daily: number[], usualMean: number, period: Period }) {
  const [highlight, setHighlight] = useState<number | null>(null)
  const { start, end } = periods[period]
  const values = daily.slice(start, end).map(value => value / seasons)
  const max = Math.max(...values, usualMean, 0.01) * 1.12
  const peak = values.indexOf(Math.max(...values))
  const selected = highlight ?? peak
  const date = (i: number) => i + start < 7 ? `12/${25 + i + start}` : `1/${i + start - 6}`
  const amount = (i: number) => `${date(i)}　${averages.format(values[i])}件`
  return (
    <div className={styles.chart}>
      <h3>日別の平均件数<span>破線は通常期</span></h3>
      <div className={styles.bars} onMouseLeave={() => setHighlight(null)}>
        {values.map((value, i) => (
          <button type="button" key={i} aria-label={amount(i)} aria-pressed={selected === i}
            onMouseEnter={() => setHighlight(i)} onFocus={() => setHighlight(i)}
            onClick={() => setHighlight(i)} onBlur={() => setHighlight(null)}>
            <span className={value > usualMean ? styles.positiveBar : styles.negativeBar}
              style={{ height: `${100 * value / max}%` }} />
            <small>{i + start === 0 || i + start === 7 ? date(i) : date(i).split('/')[1]}</small>
          </button>
        ))}
        <i style={{ bottom: `${100 * usualMean / max}%` }} />
      </div>
      <p>{selected === peak ? '最多' : '選択日'}　<strong>{amount(selected)}</strong></p>
    </div>
  )
}
