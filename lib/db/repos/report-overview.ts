import { sql } from 'drizzle-orm'
import { getDb, type AppDb } from '../client'
import { validateListInput, type DangerReportListInput } from './danger-reports.repo'
import { dangerReports } from '../schema'

export type OverviewCell = { latitude: number; longitude: number; count: number; level: number }

export function overviewGrid(input: DangerReportListInput) {
  validateListInput(input)
  const b = input.bounds
  if (!b || input.city || input.prefecture || input.ownerId || input.dangerType ||
      input.minimumDangerLevel != null || input.exactDangerLevel != null || input.createdAfter ||
      input.statuses?.join(',') !== 'approved,published,resolved,pending') return null
  const span = Math.max(b.maxLng - b.minLng, b.maxLat - b.minLat)
  if (span < 1) return null
  // Snap to a power-of-two grid in hundredths of a degree. At most 17 x 17 cells.
  const size = 2 ** Math.ceil(Math.log2(span * 100 / 16))
  return {
    size, west: Math.floor((b.minLng + 180) * 100 / size),
    east: Math.floor((b.maxLng + 180) * 100 / size),
    south: Math.floor((b.minLat + 90) * 100 / size),
    north: Math.floor((b.maxLat + 90) * 100 / size),
  }
}

type Grid = NonNullable<ReturnType<typeof overviewGrid>>

// Public counts only. No user IDs, images, text, or pending rows enter the shared cache.
export async function readOverview(db: AppDb, grid: Grid): Promise<OverviewCell[]> {
  const { size, south, north, east, west } = grid
  const y = sql`cast(round((round(${dangerReports.latitude},2) + 90) * 100) as integer) / cast(${size} as integer)`
  const x = sql`cast(round((round(${dangerReports.longitude},2) + 180) * 100) as integer) / cast(${size} as integer)`
  const rows = await db.select({
    x: sql<number>`${x}`, y: sql<number>`${y}`,
    count: sql<number>`count(*)`, level: sql<number>`max(${dangerReports.dangerLevel})`,
  }).from(dangerReports).where(sql`
    ${dangerReports.status} in ('approved','published','resolved')
    AND round(${dangerReports.latitude},2) >= ${south * size / 100 - 90 - 0.001}
    AND round(${dangerReports.latitude},2) < ${(north+1) * size / 100 - 90 - 0.001}
    AND ${x} BETWEEN ${west} AND ${east}
  `).groupBy(sql`1, 2`)
  return rows.map(row => ({
    longitude: Math.min(180, (Number(row.x) + 0.5) * size / 100 - 180),
    latitude: Math.min(90, (Number(row.y) + 0.5) * size / 100 - 90),
    count: row.count, level: row.level,
  }))
}

export async function cachedOverview(grid: Grid, origin: string) {
  const cache = (globalThis.caches as (CacheStorage & { default?: Cache }) | undefined)?.default
  const key = new Request(new URL('/__map-counts-v1/' + Object.values(grid).join('/'), origin))
  if (cache) {
    try {
      const hit = await cache.match(key)
      if (hit) return await hit.json() as OverviewCell[]
    } catch { /* Cache errors must not hide the map. */ }
  }
  const cells = await readOverview(getDb(), grid)
  if (cache) {
    try {
      await cache.put(key, Response.json(cells, { headers: { 'Cache-Control': 'public, max-age=30' } }))
    } catch { /* The source of truth remains D1. */ }
  }
  return cells
}
