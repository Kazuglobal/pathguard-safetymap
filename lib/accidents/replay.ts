import type { SnapshotMetadata } from './query'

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

export interface ReplayData {
  status: 'ready'
  area: ReplayArea
  metadata: SnapshotMetadata
  points: ReplayPoint[]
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
      p.hours.every(n => Number.isSafeInteger(n) && n >= 0))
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
