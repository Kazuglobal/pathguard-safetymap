import { getTableColumns, sql } from 'drizzle-orm'
import { assertCan, type Actor } from '../authz'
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

// One indexed query per viewer, even when they have no pending reports.
// Keep D1 statements request-local and reuse only the column metadata.
const reportColumns = Object.entries(getTableColumns(dangerReports))

// Only the query text is shared. Without statistics the planner otherwise
// favors status/created_at and scans every pending submission for empty owners.
const pendingSql = `
  SELECT * FROM danger_reports INDEXED BY idx_dr_user
  WHERE user_id = ? AND status = 'pending'
    AND round(latitude, 3) BETWEEN ? AND ?
    AND round(longitude, 3) BETWEEN ? AND ?
  ORDER BY created_at DESC LIMIT ?
`

export async function pendingForOverview(
  db: Pick<AppDb, '$client'>,
  actor: Extract<Actor, { kind: 'user' }>,
  bounds: NonNullable<DangerReportListInput['bounds']>,
  limit?: number,
) {
  const maxRows = validateListInput({ bounds, limit })
  assertCan(actor, 'select', 'danger_reports', { ownerId: actor.id, status: 'pending' })
  const params = [actor.id, bounds.minLat, bounds.maxLat, bounds.minLng, bounds.maxLng, maxRows]
  const statement = db.$client.prepare(pendingSql)
  // Local SQLite takes parameters at execution. D1 binds a fresh statement.
  const rows: Record<string, unknown>[] = 'reader' in statement
    ? (statement as unknown as import('better-sqlite3').Statement<unknown[], Record<string, unknown>>).all(...params)
    : (await statement.bind(...params).all()).results
  return rows.map(row => Object.fromEntries(reportColumns.map(([key, column]) => {
    const value = row[column.name]
    return [key, value == null ? null : column.mapFromDriverValue(value)]
  })) as typeof dangerReports.$inferSelect)
}

export function viewerPending(actor: Extract<Actor, { kind: 'user' }>, input: DangerReportListInput) {
  if (!input.bounds) throw new RangeError('Missing map bounds')
  return pendingForOverview(getDb('binding'), actor, input.bounds, input.limit)
}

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

// Store only completed public counts. Never share a Worker request's promises,
// D1 handles, response streams or private data with another request.
const hot = new Map<string, { cells: OverviewCell[]; expires: number }>()
const ttl = 30_000

// Serialized responses for empty private lists contain only the public cells.
// A new array on refresh automatically invalidates its serialized representation.
const publicBodies = new WeakMap<OverviewCell[], string>()
export function overviewResponse(cells: OverviewCell[], reports: unknown[]) {
  const headers = { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json' }
  if (reports.length) return Response.json({ cells, reports }, { headers })
  let body = publicBodies.get(cells)
  if (!body) {
    body = JSON.stringify({ cells, reports: [] })
    publicBodies.set(cells, body)
  }
  return new Response(body, { headers })
}

function remember(key: string, cells: OverviewCell[], expires: number) {
  if (expires <= Date.now() || !Number.isFinite(expires)) return
  if (!hot.has(key) && hot.size >= 64) hot.delete(hot.keys().next().value!)
  hot.set(key, { cells, expires })
}

export async function cachedOverview(grid: Grid, origin: string) {
  const cache = (globalThis.caches as (CacheStorage & { default?: Cache }) | undefined)?.default
  const id = origin + '/__map-counts-v2/' + Object.values(grid).join('/')
  const local = hot.get(id)
  if (local && local.expires > Date.now()) return local.cells
  const key = new Request(id)
  if (cache) {
    try {
      const hit = await cache.match(key)
      if (hit) {
        const expires = Number(hit.headers.get('X-Overview-Expires'))
        if (!expires || expires > Date.now()) {
          const cells = await hit.json() as OverviewCell[]
          if (expires) remember(id, cells, Math.min(expires, Date.now() + ttl))
          return cells
        }
      }
    } catch { /* Cache errors must not hide the map. */ }
  }
  const cells = await readOverview(getDb(), grid)
  const expires = Date.now() + ttl
  remember(id, cells, expires)
  if (cache) {
    try {
      await cache.put(key, Response.json(cells, { headers: { 'Cache-Control': 'public, max-age=30', 'X-Overview-Expires': String(expires) } }))
    } catch { /* The source of truth remains D1. */ }
  }
  return cells
}
