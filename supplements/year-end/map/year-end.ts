import { ALL_PREFECTURES, NATIONWIDE } from '../../../lib/user-region'
import snapshot from './year-end.json'

export const { firstYear, lastYear, baselineDays } = snapshot
export const seasons = lastYear - firstYear

export const periods = {
  both: { label: '年末年始', dates: '12/25〜1/7', start: 0, end: 14 },
  december: { label: '年末', dates: '12/25〜31', start: 0, end: 7 },
  january: { label: '年始', dates: '1/1〜7', start: 7, end: 14 },
} as const

export type Period = keyof typeof periods

// The JSON keys are JIS prefecture codes. Never rely on JSON property order
// (integer-like keys such as "10" enumerate before "01").
const prefectures = ALL_PREFECTURES.map((name, index) => {
  const code = String(index + 1).padStart(2, '0') as keyof typeof snapshot.prefectures
  return { code, name, ...snapshot.prefectures[code] }
})

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

const nationwide = {
  name: NATIONWIDE,
  code: '00',
  baseline: sum(prefectures.map(row => row.baseline)),
  daily: prefectures[0].daily.map((_, day) => sum(prefectures.map(row => row.daily[day]))),
}

export function comparePeriod(period: Period) {
  const { start, end } = periods[period]
  const days = (end - start) * seasons
  function compare(row: typeof nationwide) {
    const count = sum(row.daily.slice(start, end))
    const dailyMean = count / days
    const usualMean = row.baseline / baselineDays
    return {
      ...row, dailyMean, usualMean, count,
      change: (dailyMean / usualMean - 1) * 100,
    }
  }
  const regions = prefectures.map(compare)
  const increasing = regions.filter(row => row.change > 0).sort((a, b) => b.change - a.change)
  return { regions, increasing, national: compare(nationwide), days }
}

export function percent(value: number) {
  const precision = value !== 0 && Math.abs(value) < 0.1 ? 2 : 1
  return (value > 0 ? '+' : '') + value.toFixed(precision) + '%'
}
