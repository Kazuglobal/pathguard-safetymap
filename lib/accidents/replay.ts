import { COMMUTE_HOURS, type AccidentQuery, type Participant, type SnapshotMetadata } from './query'
import { distanceMeters } from '@/lib/route-privacy'

export const RADII = [300, 500, 1000, 3000] as const

export interface ReplayArea {
  latitude: number
  longitude: number
  radius: (typeof RADII)[number]
}

export interface ReplayPoint {
  id: string
  kind: 'intersection' | 'road'
  latitude: number
  longitude: number
  hours: number[]
}

export interface ReplayRecord extends ReplayPoint {
  pedestrian: number[]
  bicycle: number[]
}

export interface ReplayData {
  status: 'ready'
  area: ReplayArea
  metadata: SnapshotMetadata
  points: ReplayRecord[]
}

export type ReplayResponse = ReplayData | { status: 'preparing' | 'tooDense' }

export function parseReplayArea(params: URLSearchParams): ReplayArea | null {
  const coordinate = (key: string) => {
    const value = params.get(key)
    return value && /^\d{2,3}(?:\.\d{1,6})?$/.test(value) ? Number(value) : NaN
  }
  const latitude = coordinate('latitude')
  const longitude = coordinate('longitude')
  const radius = RADII.find(value => String(value) === params.get('radius'))
  if (!(latitude >= 20 && latitude <= 46 && longitude >= 122 && longitude <= 154 && radius)) return null
  return { latitude, longitude, radius }
}

export function matchesReplayArea(data: ReplayData, area: ReplayArea) {
  return data.area?.latitude === area.latitude && data.area.longitude === area.longitude &&
    data.area.radius === area.radius && data.metadata?.years?.length > 0 &&
    Array.isArray(data.points) && data.points.every(p =>
      Number.isFinite(p.latitude) && Number.isFinite(p.longitude) &&
      Array.isArray(p.hours) && p.hours.length === 24 &&
      p.hours.every(n => Number.isSafeInteger(n) && n >= 0) &&
      [p.bicycle, p.pedestrian].every(values => Array.isArray(values) && values.length === 24 &&
        values.every((n, h) => Number.isSafeInteger(n) && n >= 0 && n <= p.hours[h])))
}

export type Period = AccidentQuery['time']
export const PERIODS = [
  { id: 'all', name: '全体', range: '全時間帯' },
  { id: 'morning', name: '登校', range: '7〜9時' },
  { id: 'afternoon', name: '下校', range: '14〜17時' },
  { id: 'evening', name: '夕方', range: '17〜19時' },
] as const

export function inPeriod(h: number, period: Period) {
  return period === 'all' || COMMUTE_HOURS[period].includes(h)
}

export function participantPoints(records: ReplayRecord[], kind: Participant): ReplayPoint[] {
  if (kind === 'all') return records
  return records.filter(p => p[kind].some(Boolean)).map(p => ({ ...p, hours: p[kind] }))
}

export function periodPoints(points: ReplayPoint[], period: Period): ReplayPoint[] {
  if (period === 'all') return points
  return points.filter(p => COMMUTE_HOURS[period].some(h => p.hours[h]))
    .map(p => ({ ...p, hours: p.hours.map((n, h) => inPeriod(h, period) ? n : 0) }))
}

function distanceFrom(area: ReplayArea, point: ReplayPoint) {
  return distanceMeters([area.longitude, area.latitude], [point.longitude, point.latitude])
}

export function tourStops(points: ReplayPoint[], area: ReplayArea) {
  return points.map(point => ({ point, count: total(point.hours), distance: distanceFrom(area, point) }))
    .sort((a, b) => b.count - a.count || a.distance - b.distance || a.point.id.localeCompare(b.point.id))
    .slice(0, 5).map(item => item.point)
}

export function positionLabel(area: ReplayArea, point: ReplayPoint) {
  const meters = Math.round(distanceFrom(area, point))
  if (meters < 10) return '中心付近'
  const east = (point.longitude - area.longitude) * Math.cos(area.latitude * Math.PI / 180)
  const north = point.latitude - area.latitude
  const index = (Math.round(Math.atan2(east, north) * 4 / Math.PI) + 8) % 8
  const direction = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][index]
  return `中心から${direction}へ約${meters.toLocaleString()}m`
}

export function hourCounts(points: ReplayPoint[]) {
  const counts = Array<number>(24).fill(0)
  for (const point of points) point.hours.forEach((n, h) => { counts[h] += n })
  return counts
}

export function total(counts: number[]) {
  return counts.reduce((sum, n) => sum + n, 0)
}

/** 再生中だけ、該当地点がない時間を飛ばす。手動では24時間すべてを選べる。 */
export function nextHour(counts: number[], hour: number | null) {
  for (let step = 1; step <= 24; step++) {
    const next = ((hour ?? -1) + step) % 24
    if (counts[next]) return next
  }
  return null
}
