import areas from './year-end-areas.json'
import { ALL_PREFECTURES } from '../../../lib/user-region'
import { baselineDays, periods, seasons, type Period } from './year-end'

export interface Area {
  code: string
  name: string
  city?: string
  parent?: Pick<Area, 'code' | 'name' | 'path' | 'bounds' | 'center'>
  path: string
  bounds: number[]
  center: number[]
  daily: number[]
  winters: number[][]
  hours: number[][]
}

export function extent(parts: Area[]) {
  return [
    Math.min(...parts.map(p => p.bounds[0])), Math.min(...parts.map(p => p.bounds[1])),
    Math.max(...parts.map(p => p.bounds[2])), Math.max(...parts.map(p => p.bounds[3])),
  ]
}

function combine(parts: Area[], name: string, code: string): Area {
  const sum = (fn: (p: Area) => number) => parts.reduce((n, p) => n + fn(p), 0)
  function matrix(key: 'winters' | 'hours') {
    return parts[0][key].map((row, i) => row.map((_, j) => sum(p => p[key][i][j])))
  }
  return {
    name, code, path: '', bounds: extent(parts),
    center: parts[0].center,
    daily: parts[0].daily.map((_, i) => sum(p => p.daily[i])),
    winters: matrix('winters'), hours: matrix('hours'),
  }
}

export const wards: Area[] = areas
const cities = wards.flatMap(({ parent }) => {
  if (!parent) return []
  const members = wards.filter(p => p.city === parent.name && p.code.slice(0, 2) === parent.code.slice(0, 2))
  return [{ ...combine(members, parent.name, parent.code), ...parent }]
})
export const municipalities = [...wards.filter(p => !p.city), ...cities].sort((a, b) => a.code.localeCompare(b.code))
export const locations = [...municipalities, ...wards.filter(p => p.city)]
export const prefectureName = (code: string) => ALL_PREFECTURES[Number(code.slice(0, 2)) - 1]

export function areasFor(pref: string, separateWards: boolean) {
  const parts = (separateWards ? wards : municipalities).filter(p => p.code.startsWith(pref))
  return {
    parts,
    total: combine(parts, prefectureName(pref), pref),
    hasWards: cities.some(city => city.code.startsWith(pref)),
  }
}

export function periodCount([, december, january]: number[], period: Period) {
  return period === 'both' ? december + january : period === 'december' ? december : january
}

export function areaStats(area: Area, period: Period) {
  const { start, end } = periods[period]
  const days = (end - start) * seasons
  const count = area.daily.slice(start, end).reduce((n, v) => n + v, 0)
  const baseline = area.winters.reduce((n, row) => n + row[0], 0)
  const expected = baseline * days / baselineDays
  const change = baseline ? 100 * (count * baselineDays - baseline * days) / (baseline * days) : null
  // Use the comparison period, not the observed holiday count, to avoid
  // hiding decreases preferentially. This is a display rule, not a test.
  return { area, days, count, baseline, expected, change, sparse: expected < 5 }
}

export type AreaStats = ReturnType<typeof areaStats>
