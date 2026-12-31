import { ALL_PREFECTURES } from '../../../lib/user-region'
import type { Period } from './year-end'
import readings from './year-end-readings.json'

// Japan Post UTF-8 nationwide address file (2026-11). Joined on the first five
// digits, stripping district names, using shared ward prefixes for city names.
// Keep this index independent of the much larger, lazy-loaded polygons.
export const placeIndex = Object.entries(readings).sort(([a], [b]) => a.localeCompare(b))
  .map(([code, [name, kana]]) => ({
    code, name, kana, normalized: normalize(name), prefecture: ALL_PREFECTURES[Number(code.slice(0, 2)) - 1],
    ward: name.endsWith('区') && name.includes('市'),
  }))

const dividedCities = new Set(placeIndex.filter(p => p.ward).map(p => p.name.slice(0, p.name.indexOf('市') + 1)))

function normalize(query: string) {
  return query.normalize('NFKC').replace(/\s/g, '')
    .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96))
}

export function searchPlaces(query: string) {
  const term = normalize(query)
  if (!term) return []
  const hits = placeIndex.filter(p => (p.prefecture + p.normalized).includes(term) ||
    (p.prefecture + p.kana).includes(term))
  const rank = (p: typeof placeIndex[number]) =>
    p.normalized === term || p.kana === term ? 0 : p.normalized.startsWith(term) || p.kana.startsWith(term) ? 1 : 2
  return hits.sort((a, b) => rank(a) - rank(b))
}

export const orders = {
  difference: '増加件数が多い順', change: '増加率が高い順', count: '事故件数が多い順', code: '自治体コード順',
}

export interface MapView {
  local: boolean
  listMode: boolean
  code: string
  period: Period
  byCount: boolean
  separate: boolean
  order: keyof typeof orders
  hours: boolean
}

export const defaultView: MapView = {
  local: false, listMode: false, code: '00', period: 'both', byCount: false, separate: false, order: 'difference', hours: false,
}

export function parseView(hash: string): MapView {
  const [path, params] = hash.split('?')
  const match = /^#(national|municipalities)(?:\/(\d{2}(?:\d{3})?))?(?:\/(both|december|january))?$/.exec(path)
  if (!match) return defaultView
  const local = match[1] === 'municipalities'
  const code = match[2] || '00'
  const prefix = code.slice(0, 2)
  const city = local ? placeIndex.find(p => p.code === code) : undefined
  const query = new URLSearchParams(params)
  const order = query.get('order')
  return {
    local, code: city ? city.code : Number(prefix) <= 47 ? prefix : '00',
    listMode: !local && query.get('view') === 'list',
    period: (match[3] as Period) || 'both',
    byCount: local && query.get('metric') === 'count',
    separate: local && (city?.ward || (query.get('wards') === '1' && !dividedCities.has(city?.name ?? ''))),
    order: local && (order === 'change' || order === 'count' || order === 'code') ? order : 'difference',
    hours: local && query.get('detail') === 'hours',
  }
}

export function viewHash(view: MapView) {
  const { local, code, period, byCount, separate, order, hours } = view
  if (!local && !view.listMode && code === '00' && period === 'both') return ''
  const path = '#' + (local ? 'municipalities' : 'national') + '/' + code + '/' + period
  const params = new URLSearchParams()
  if (!local && view.listMode) params.set('view', 'list')
  if (local && byCount) params.set('metric', 'count')
  if (local && separate) params.set('wards', '1')
  if (local && order !== 'difference') params.set('order', order)
  if (local && hours) params.set('detail', 'hours')
  return params.size ? path + '?' + params.toString() : path
}
