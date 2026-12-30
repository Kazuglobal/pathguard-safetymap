import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

import { ACCIDENT_PREFECTURES, ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { ACCIDENT_PLACES_META, TIME_SLOTS } from '@/lib/accidents/places'
import { WEEKDAY_CSV, weekdayHours } from '@/lib/accidents/weekday-hours'
import { NATIONAL_HOURS, sum } from '@/lib/lp-town'

it('平日24時間の都道府県計がすべて全国計と一致し、全日件数を超えない', () => {
  const national = weekdayHours()
  const regions = ACCIDENT_PREFECTURES.map(({ code }) => weekdayHours(code))
  expect(national).toHaveLength(24)
  expect(regions).toHaveLength(47)
  for (const [hour, row] of national.entries()) {
    const regionRows = regions.map(hours => hours[hour])
    expect(row).toEqual(row.map((_, i) => sum(regionRows.map(values => values[i]))))
    expect(row[1]).toBeLessThanOrEqual(NATIONAL_HOURS.walk[hour])
    expect(row[2]).toBeLessThanOrEqual(NATIONAL_HOURS.bike[hour])
  }
  // 警察庁原本から地域分けせずに再集計した数。両当事者に該当するときも1件とする。
  expect([0, 1, 2].map(i => sum(national.map(row => row[i])))).toEqual([1568087, 202745, 381120])
  for (const [key, total] of [['morning', 293966], ['afternoon', 280675]] as const) {
    const slot = TIME_SLOTS.find(item => item.key === key)!
    expect(sum(national.map(([all], hour) => slot.includes({ hour, dayOff: false }) ? all : 0))).toBe(total)
  }
  expect(() => weekdayHours('00')).toThrow()
})

it('公開CSVの地域・時刻・全件数・出典が画面用の集計と一致する', () => {
  const { firstYear, lastYear } = ACCIDENT_PLACES_META
  const csv = readFileSync(`public${WEEKDAY_CSV}`, 'utf8')
  expect(csv.startsWith('\uFEFF')).toBe(true)
  const [header, ...lines] = csv.trim().split(/\r?\n/)
  expect(header).toContain('土日祝')
  expect(header).toContain('高速')
  expect(lines).toHaveLength(48 * 24)
  const expected: string[] = []
  for (const { code, name } of [{ code: 'jp', name: '全国' }, ...ACCIDENT_PREFECTURES]) {
    const rows = weekdayHours(code)
    expect(rows).toHaveLength(24)
    for (const [hour, counts] of rows.entries()) {
      if (!counts.every(n => Number.isSafeInteger(n) && n >= 0 && n <= counts[0])) throw Error(`${code} ${hour}時台`)
      expected.push([name, firstYear, lastYear, hour, ...counts, ACCIDENT_SOURCE, 'PathGuardian'].join(','))
    }
  }
  expect(lines).toEqual(expected)
})
