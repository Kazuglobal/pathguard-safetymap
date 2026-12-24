import 'server-only'
import { earthRadius } from '@turf/turf'
import { distanceMeters } from '@/lib/route-privacy'
import { snapshot, type RankingDatabase } from './server'
import type { ReplayArea, ReplayPoint, ReplayRecord, ReplayResponse } from './replay'

const MAX_ROWS = 10_000

type HourRow = Pick<ReplayPoint, 'id' | 'kind' | 'latitude' | 'longitude'> &
  { hour: number; count: number; pedestrian: number; bicycle: number }

// Public points are the representative positions of verified roads and intersections.
// Only the published aggregate tables are accessible here.
export async function replay(db: RankingDatabase, area: ReplayArea): Promise<ReplayResponse> {
  const metadata = await snapshot(db)
  if (!metadata) return { status: 'preparing' }

  const { latitude, longitude, radius } = area
  const arc = radius / earthRadius
  const dy = arc * 180 / Math.PI
  const dx = Math.asin(Math.sin(arc) / Math.cos(latitude * Math.PI / 180)) * 180 / Math.PI

  // Filter locations before looking up the hourly counts by (version, location_id).
  const { results } = await db.prepare(`
    SELECT l.id, l.kind, l.latitude, l.longitude, c.hour, SUM(c.count) AS count,
      SUM(CASE WHEN (c.participants & 2) != 0 THEN c.count ELSE 0 END) AS pedestrian,
      SUM(CASE WHEN (c.participants & 1) != 0 THEN c.count ELSE 0 END) AS bicycle
    FROM accident_locations l CROSS JOIN accident_location_counts c
    WHERE l.version = ? AND l.latitude BETWEEN ? AND ? AND l.longitude BETWEEN ? AND ?
      AND c.version = l.version AND c.location_id = l.id
      AND c.year IN (${metadata.years.map(() => '?').join(',')})
    GROUP BY l.id, c.hour LIMIT ?
  `).bind(metadata.version, latitude - dy, latitude + dy, longitude - dx, longitude + dx,
    ...metadata.years, MAX_ROWS + 1).all<HourRow>()

  if (results.length > MAX_ROWS) return { status: 'tooDense' }
  const points = new Map<string, ReplayRecord>()
  for (const { id, kind, latitude: lat, longitude: lng, hour, count, pedestrian, bicycle } of results) {
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isSafeInteger(count) || count <= 0) {
      throw new Error('Invalid hourly counts')
    }
    let point = points.get(id)
    if (!point) {
      if (distanceMeters([longitude, latitude], [lng, lat]) > radius) continue
      point = { id, kind, latitude: lat, longitude: lng, hours: Array(24).fill(0),
        pedestrian: Array(24).fill(0), bicycle: Array(24).fill(0) }
      points.set(id, point)
    }
    point.hours[hour] = count
    point.pedestrian[hour] = pedestrian
    point.bicycle[hour] = bicycle
  }
  return { status: 'ready', area, metadata, points: Array.from(points.values()) }
}
