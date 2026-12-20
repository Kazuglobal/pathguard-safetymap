import { expect, it } from 'vitest'
import { comparePeriod, periods, type Period } from '@/lib/accidents/year-end'
import {
  areasFor, areaStats, locations, municipalities, periodCount, wards,
} from '@/lib/accidents/year-end-municipalities'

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
