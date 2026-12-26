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
  const peak = Math.max(...values)
  const peaks = values.flatMap((v, i) => v === peak ? [i] : [])
  const date = (i: number) => i + start < 7 ? `12/${25 + i + start}` : `1/${i + start - 6}`
  const amount = (i: number) => `${date(i)}　${averages.format(values[i])}件`
  return (
    <div className={styles.chart}>
      <h3>日別の平均件数<span>破線は通常期</span></h3>
      {Array.from({ length: values.length / 7 }, (_, week) => (
        <div key={week} className={styles.bars} onMouseLeave={() => setHighlight(null)}>
          {values.slice(week * 7, week * 7 + 7).map((value, day) => {
            const i = week * 7 + day
            return <button type="button" key={i} aria-label={amount(i)} aria-pressed={highlight === null ? value === peak : highlight === i}
              onMouseEnter={() => setHighlight(i)} onFocus={() => setHighlight(i)}
              onClick={() => setHighlight(i)} onBlur={() => setHighlight(null)}>
              <span className={value > usualMean ? styles.positiveBar : styles.negativeBar}
                style={{ height: `${100 * value / max}%` }} />
              <small>{day === 0 ? date(i) : date(i).split('/')[1]}</small>
            </button>
          })}
          <i style={{ bottom: `${100 * usualMean / max}%` }} />
        </div>
      ))}
      <p aria-live="polite">{highlight === null
        ? <>最多　<strong>{peaks.map(date).join('・')}　{averages.format(peak)}件</strong></>
        : <>選択日　<strong>{amount(highlight)}</strong></>}</p>
      <details>
        <summary>日別の表を見る</summary>
        <table>
          <thead><tr><th>日付</th><th>{seasons}回の合計</th><th>1日平均</th></tr></thead>
          <tbody>{values.map((v, i) => <tr key={i}>
            <th>{date(i)}</th><td>{counts.format(daily[start + i])}件</td><td>{averages.format(v)}件</td>
          </tr>)}</tbody>
        </table>
      </details>
    </div>
  )
}
