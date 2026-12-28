import data from '@/lib/data/weekday-towns.json'
import type { Participant } from './places'
import { weekdayAreaCode } from './weekday-area'

export const WEEKDAY_TOWNS_CSV = `/data/lp/weekday-towns-${data.firstYear}-${data.lastYear}.csv`
export type WeekdayCounts = Record<Participant, { morning: number; afternoon: number }>

// scripts/accidents/places/weekday_hours.py が全件・歩行者・自転車の順で朝と午後を集計。
const rows: Readonly<Record<string, readonly number[]>> = data.counts

export function hasWeekdayCounts(code: string) {
  return Object.hasOwn(rows, weekdayAreaCode(code))
}

export function weekdayCounts(code: string): WeekdayCounts {
  if (!hasWeekdayCounts(code)) throw new Error('平日の朝・午後の集計がない地域です')
  const row = rows[weekdayAreaCode(code)]
  return {
    all: { morning: row[0], afternoon: row[3] },
    pedestrian: { morning: row[1], afternoon: row[4] },
    bicycle: { morning: row[2], afternoon: row[5] },
  }
}
