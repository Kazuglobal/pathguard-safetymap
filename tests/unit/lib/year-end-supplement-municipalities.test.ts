import { expect, it } from 'vitest'
import { comparePeriod, periods, type Period } from '@/supplements/year-end/map/year-end'
import { defaultView, parseView, placeIndex, searchPlaces, viewHash } from '@/supplements/year-end/map/year-end-view'
import {
  areasFor, areaStats, locations, municipalities, periodCount, wards,
} from '@/supplements/year-end/map/year-end-municipalities'

it('reconciles every local baseline and day with all 47 prefectures at both resolutions', () => {
  expect(municipalities).toHaveLength(1741)
  expect(wards).toHaveLength(1890)
  expect(new Set(locations.map(p => p.code)).size).toBe(locations.length)
  for (const { code, daily, baseline } of comparePeriod('both').regions) {
    for (const separate of [false, true]) {
      const { total } = areasFor(code, separate)
      expect(total.daily).toEqual(daily)
      expect(areaStats(total, 'both').baseline).toBe(baseline)
    }
  }
})

it('reconciles daily, seasonal and hourly data even for areas with zero crashes', () => {
  const sum = (values: number[]) => values.reduce((n, v) => n + v, 0)
  for (const row of locations) {
    expect(row.path).toMatch(/^M[\d,M Z]+Z$/)
    for (const key of Object.keys(periods) as Period[]) {
      const { count, baseline } = areaStats(row, key)
      expect(sum(row.hours.map(v => v[0]))).toBe(baseline)
      for (const parts of [row.hours, row.winters]) {
        expect(sum(parts.map(v => periodCount(v, key)))).toBe(count)
      }
    }
  }
})

it('handles reorganization, Okinawa legacy records, zero and small denominators', () => {
  const lookup = (code: string) => areaStats(locations.find(p => p.code === code)!, 'both')
  expect(lookup('22130').area.name).toBe('浜松市')
  expect(locations.filter(p => p.name.startsWith('浜松市'))).toHaveLength(1)
  expect(lookup('47210').baseline).toBe(516)
  expect(lookup('47361').count).toBe(1)
  expect(lookup('47362').count).toBe(5)
  expect(lookup('13402').change).toBeNull()
  expect(lookup('13402').sparse).toBe(true)
  expect(lookup('47361').sparse).toBe(true)
  expect(lookup('02201').expected).toBeCloseTo(144.56)
  expect(lookup('02201').count).toBe(166)
})

it('matches every search entry to the map, including designated cities and their wards', () => {
  const names = new Map(locations.map(p => [p.code, p]))
  expect(placeIndex).toHaveLength(names.size)
  for (const p of placeIndex) {
    expect(names.get(p.code)?.name).toBe(p.name)
    expect(p.ward).toBe(!!names.get(p.code)?.city)
    expect(p.kana).toMatch(/^[ァ-ヶー]+$/)
  }
  expect(searchPlaces(' はちのへ ')[0].code).toBe('02203')
  expect(searchPlaces('ﾊﾁﾉﾍｼ')[0].code).toBe('02203')
  expect(searchPlaces('府中市').map(p => p.prefecture)).toEqual(['東京都', '広島県'])
  expect(searchPlaces('よこはましこうほくく')[0].code).toBe('14109')
  expect(searchPlaces('ハママツシ')[0].code).toBe('22130')
  expect(searchPlaces('さいたま市')[0].code).toBe('11100')
})

it('preserves shared comparisons, infers ward mode on older links and rejects invalid values', () => {
  expect(viewHash({ ...defaultView, listMode: true })).toBe('#national/00/both?view=list')
  expect(parseView('#national/00/both?view=list').listMode).toBe(true)
  expect(parseView('#national/00/both?view=invalid').listMode).toBe(false)
  expect(parseView('#municipalities/02/both?view=list').listMode).toBe(false)
  for (const code of ['14', '14109', '14201']) {
    const view = { ...defaultView, local: true, code, byCount: true, separate: true, hours: true, order: 'code' as const }
    expect(parseView(viewHash(view))).toEqual(view)
  }
  expect(parseView('#municipalities/14109/both').separate).toBe(true)
  expect(parseView('#municipalities/14100/january?wards=1').separate).toBe(false)
  expect(parseView('#municipalities/02203/both').code).toBe('02203')
  expect(parseView('#municipalities/99999/both?order=invalid').code).toBe('00')
  expect(parseView('#national/02/january')).toEqual({ ...defaultView, code: '02', period: 'january' })
  expect(parseView('')).toEqual(defaultView)
})
