import data from '@/lib/data/weekday-towns.json'
import type { Participant } from './places'

export const WEEKDAY_TOWNS_CSV = `/data/lp/weekday-towns-${data.firstYear}-${data.lastYear}.csv`
export type WeekdayCounts = Record<Participant, { morning: number; afternoon: number }>

// scripts/accidents/places/weekday_hours.py が全件・歩行者・自転車の順で朝と午後を集計。
const rows: Readonly<Record<string, readonly number[]>> = data.counts

/** 浜松市の旧北区を今の2区に振り分けられないため、選択時に市全体と明示する。 */
export function usesHamamatsuTotal(code: string) {
  return code === '22138' || code === '22139' || code === '22140'
}

export function hasWeekdayCounts(code: string) {
  return Object.hasOwn(rows, usesHamamatsuTotal(code) ? '22130' : code)
}

export function weekdayCounts(code: string): WeekdayCounts {
  if (!hasWeekdayCounts(code)) throw new Error('平日の朝・午後の集計がない地域です')
  const row = rows[usesHamamatsuTotal(code) ? '22130' : code]
  return {
    all: { morning: row[0], afternoon: row[3] },
    pedestrian: { morning: row[1], afternoon: row[4] },
    bicycle: { morning: row[2], afternoon: row[5] },
  }
}
