import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

import { parseAreaIndex } from '@/lib/accidents/areas'
import { ACCIDENT_PREFECTURES, ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { TIME_SLOTS } from '@/lib/accidents/places'
import { weekdayAreaId } from '@/lib/accidents/weekday-area'
import { weekdayHours } from '@/lib/accidents/weekday-hours'
import { WEEKDAY_TOWNS_CSV, weekdayCounts } from '@/lib/accidents/weekday-towns'
import { TOWN_YEARS, sum } from '@/lib/lp-town'

const areas = parseAreaIndex(JSON.parse(readFileSync('public/data/accidents/areas.json', 'utf8')))
const slots = ['morning', 'afternoon'] as const
const participants = ['all', 'pedestrian', 'bicycle'] as const
const values = (code: string) => {
  const counts = weekdayCounts(code)
  return slots.flatMap(time => participants.map(who => counts[who][time]))
}

it('市区町村のCSVは政令市の二重集計をせず、各行が地域選択の件数と一致する', () => {
  const csv = readFileSync(`public${WEEKDAY_TOWNS_CSV}`, 'utf8')
  expect(csv.startsWith('\uFEFF')).toBe(true)
  const [header, ...lines] = csv.trim().split(/\r?\n/)
  expect(header).toMatch(/土日祝.+高速.+7〜8時台.+14〜16時台/)
  const expected: string[] = []
  for (const { name, code } of ACCIDENT_PREFECTURES) {
    const towns: [string, string][] = JSON.parse(readFileSync(`public/data/lp/town-hours/${code}.json`, 'utf8')).towns
    if (code === '47') towns.push(['47-unknown', '市区町村不明'])
    const totals = [0, 0, 0, 0, 0, 0]
    for (const [id, town] of towns) {
      const row = values(id)
      for (const [i, n] of row.entries()) {
        if (!Number.isSafeInteger(n) || n < 0 || n > row[i < 3 ? 0 : 3]) throw Error(id)
        totals[i] += n
      }
      expected.push([name, town, id.endsWith('-unknown') ? '' : id, TOWN_YEARS.first, TOWN_YEARS.last,
        ...row, ACCIDENT_SOURCE, 'PathGuardian'].join(','))
    }
    expect(totals).toEqual(values(code))
  }
  expect(lines).toHaveLength(1891)
  expect(lines).toEqual(expected)
})

it('47都道府県と全国は地図と同じ時間帯で集計し、全ての市区町村・政令市から件数を引ける', () => {
  for (const code of ['jp', ...ACCIDENT_PREFECTURES.map(item => item.code)]) {
    const hours = weekdayHours(code)
    expect(values(code)).toEqual(slots.flatMap(time => {
      const slot = TIME_SLOTS.find(s => s.key === time)!
      const included = hours.filter((_, hour) => slot.includes({ hour, dayOff: false }))
      return participants.map((_, i) => sum(included.map(row => row[i])))
    }))
  }
  for (const city of areas.cities) {
    const wards = areas.towns.filter(town => town.code.startsWith(city.code.slice(0, 2))
      && town.name.startsWith(city.name) && town.name.endsWith('区'))
    expect(wards.length).toBeGreaterThan(0)
    if (city.code === '22130') {
      for (const ward of wards) expect(values(ward.code)).toEqual(values(city.code))
    } else {
      const rows = wards.map(ward => values(ward.code))
      expect(values(city.code)).toEqual(rows[0].map((_, i) => sum(rows.map(row => row[i]))))
    }
  }
  expect(areas.towns.every(town => values(town.code).length === 6)).toBe(true)
  expect(() => weekdayCounts('00')).toThrow()
  expect(() => weekdayCounts('constructor')).toThrow()
})

it('地域を選ぶとその行に移動し、区別の集計がない浜松市だけは同じ市全体に移動する', () => {
  expect(weekdayAreaId('')).toBe('weekday')
  const municipalities = [...areas.cities, ...areas.towns]
  expect(municipalities.map(area => weekdayAreaId(area.code))).toEqual(
    municipalities.map(({ code }) => 'weekday-' + (['22138', '22139', '22140'].includes(code) ? '22130' : code)),
  )
})

it('旧区の再編、旧町名、市区町村不明を原本の記録と照合する', () => {
  expect(values('22130')).toEqual([6100, 321, 1507, 4834, 366, 801])
  expect(values('40231')).toEqual([208, 17, 67, 194, 26, 42])
  expect(values('47-unknown')).toEqual([35, 6, 5, 27, 3, 1])
  expect(values('13101')).toEqual([277, 60, 98, 523, 100, 155])
})
