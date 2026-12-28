// scripts/accidents/places/weekday_hours.py で本票から生成。サーバーで必要な地域だけを描画する。
import data from '@/lib/data/weekday-accidents.json'

export const WEEKDAY_CSV = `/data/lp/weekday-accidents-${data.firstYear}-${data.lastYear}.csv`
const hours: Readonly<Record<string, readonly number[][]>> = data.hours

/** 0〜23時台の平日の人身事故。各行は全件、そのうち歩行者、自転車。 */
export function weekdayHours(code = 'jp') {
  if (!Object.hasOwn(hours, code)) throw new Error('平日の事故件数がない地域です')
  return hours[code]
}
