import { distanceMeters } from '@/lib/route-privacy'
import { parseReplayArea, PERIODS, total, type ReplayArea, type ReplayPoint, type Period } from './replay'
import type { Participant } from './places'

export type Coord = [number, number]
export type Condition = 'rain' | 'dusk'
export type Cell = { center: Coord; count: number }
export type Path = { coords: Coord[]; lengths: number[]; meters: number }
export type Stop = { at: number; point: ReplayPoint }
export type Walk = Path & { stops: Stop[]; count: number; partial: boolean }
export type Trip = { home: Coord; destination: ReplayArea; name: string; via?: Coord }

export const centerOf = (area: ReplayArea): Coord => [area.longitude, area.latitude]
export const positionOf = (p: ReplayPoint): Coord => [p.longitude, p.latitude]
export const BUFFER = 50
export const STORAGE_KEY = 'pathguardian.local.school-walk.v1'

export function conditionCells(rows: number[][], area: ReplayArea, condition: Condition) {
  const cells: Cell[] = []
  for (const [id, rain, dusk] of rows) {
    const count = condition === 'rain' ? rain : dusk
    if (!count) continue
    const latitude = (Math.floor(id / 100000) + .5) / 400
    const longitude = (id % 100000 + .5) / 400
    if (Math.abs(latitude - area.latitude) > .03 || Math.abs(longitude - area.longitude) > .05) continue
    const center: Coord = [longitude, latitude]
    if (distanceMeters(centerOf(area), center) <= area.radius) cells.push({ center, count })
  }
  return cells
}

function validCoord(v: unknown): v is Coord {
  return Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) &&
    v[0] >= 122 && v[0] <= 154 && v[1] >= 20 && v[1] <= 46
}

export function readTrip(value: string | null): Trip | null {
  if (!value) return null
  try {
    const t = JSON.parse(value)
    const destination = parseReplayArea(new URLSearchParams(t.destination))
    if (!destination || !validCoord(t.home) || (t.via && !validCoord(t.via)) || typeof t.name !== 'string') return null
    return { destination, home: t.home, name: t.name.slice(0, 100), via: t.via || undefined }
  } catch { return null }
}

// No name, route geometry, origin or intermediate stop goes into the shared link.
export function shareHash(area: ReplayArea, period: Period, participant: Participant) {
  const params = new URLSearchParams({
    latitude: area.latitude.toFixed(3), longitude: area.longitude.toFixed(3), radius: String(area.radius),
    time: period, participant,
  })
  return '#' + params
}

export function sharedView(hash: string) {
  const p = new URLSearchParams(hash.slice(1))
  const area = parseReplayArea(p)
  if (!area) return null
  const period = PERIODS.find(v => v.id === p.get('time'))?.id ?? 'all'
  const participant = (['all', 'pedestrian', 'bicycle'] as const).find(v => v === p.get('participant')) ?? 'all'
  return { area, period, participant }
}

export function pathFrom(coords: Coord[]): Path {
  if (!Array.isArray(coords) || coords.length < 2 || coords.length > 5000 || !coords.every(validCoord)) throw Error('Invalid route')
  const lengths = [0]
  let meters = 0
  for (let i = 1; i < coords.length; i++) {
    meters += distanceMeters(coords[i - 1], coords[i])
    lengths.push(meters)
  }
  if (!meters) throw Error('Empty route')
  return { coords, lengths, meters }
}

export async function getWalks(trip: Trip, signal: AbortSignal): Promise<Path[]> {
  const stops = [trip.home, ...(trip.via ? [trip.via] : []), centerOf(trip.destination)]
  const key = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim()
  if (!key || !stops.every(validCoord)) throw Error('Invalid request')
  const query = new URLSearchParams({
    geometries: 'geojson', overview: 'full', alternatives: String(!trip.via), access_token: key,
  })
  const url = 'https://api.mapbox.com/directions/v5/mapbox/walking/' + stops.map(c => c.join(',')).join(';')
  const r = await fetch(url + '?' + query, { signal, referrerPolicy: 'no-referrer', cache: 'no-store' })
  if (!r.ok) throw Error('Directions unavailable')
  const data = await r.json()
  if (data.code !== 'Ok' || !data.routes?.length) throw Error('No route')
  return data.routes.slice(0, 3).map((r: { geometry: GeoJSON.LineString }) => pathFrom(r.geometry.coordinates as Coord[]))
}

// Project onto each segment in a local metric plane. Count each location only once, even on a loop.
export function analyzeWalk(path: Path, points: ReplayPoint[], area: ReplayArea): Walk {
  const xScale = Math.cos(area.latitude * Math.PI / 180)
  const stops: Stop[] = []
  const partial = path.coords.some(coord => distanceMeters(centerOf(area), coord) + BUFFER > area.radius)
  const segments = path.coords.slice(1).map(([lng, lat], i) => {
    const [x, y] = path.coords[i]
    const dx = (lng - x) * xScale, dy = lat - y
    return { x, y, dx, dy, squared: dx * dx + dy * dy }
  })
  for (const point of points) {
    let best = Infinity, at = 0
    for (let i = 0; i < segments.length; i++) {
      const { x, y, dx, dy, squared } = segments[i]
      const px = (point.longitude - x) * xScale, py = point.latitude - y
      const t = squared ? Math.max(0, Math.min(1, (px * dx + py * dy) / squared)) : 0
      const d2 = (px - t * dx) ** 2 + (py - t * dy) ** 2
      if (d2 < best) {
        best = d2
        at = path.lengths[i] + t * (path.lengths[i + 1] - path.lengths[i])
      }
    }
    if (Math.sqrt(best) * 111195 <= BUFFER) stops.push({ at, point })
  }
  stops.sort((a, b) => a.at - b.at)
  return { ...path, partial, stops, count: stops.reduce((sum, s) => sum + total(s.point.hours), 0) }
}

export function walkPosition(path: Path, meters: number): Coord {
  const i = path.lengths.findIndex(n => n > meters)
  if (i === -1) return path.coords[path.coords.length - 1]
  if (i === 0) return path.coords[0]
  const t = (meters - path.lengths[i - 1]) / (path.lengths[i] - path.lengths[i - 1])
  const [x, y] = path.coords[i - 1]
  return [x + t * (path.coords[i][0] - x), y + t * (path.coords[i][1] - y)]
}
