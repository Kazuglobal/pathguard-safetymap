// @vitest-environment node
import { expect, it, vi } from 'vitest'
import type { AppDb } from '@/lib/db/client'
import { createTestDatabase } from '@/lib/db/testing'
import { createDangerReportsRepo } from '@/lib/db/repos/danger-reports.repo'
import { cachedOverview, overviewGrid, overviewResponse, pendingForOverview, readOverview } from '@/lib/db/repos/report-overview'

const statuses = ['approved', 'published', 'resolved', 'pending']
const bounds = { minLng: 139, maxLng: 141, minLat: 34, maxLat: 36 }
const input = { bounds, statuses }
const actor = { kind: 'user', id: 'viewer', email: null, isAdmin: false } as const

it('shares only aggregate counts for unfiltered wide maps', async () => {
  const { db, sqlite } = createTestDatabase()
  try {
    const grid = overviewGrid(input)!
    expect(overviewGrid({ ...input, city: 'Tokyo' })).toBeNull()
    expect(overviewGrid({ ...input, ownerId: 'viewer' })).toBeNull()
    const insert = sqlite.prepare(`INSERT INTO danger_reports
      (id,user_id,title,danger_type,danger_level,latitude,longitude,status)
      VALUES (?, ?, 'private text','traffic',?,35.001,139.001,?)`)
    for (const [i,status] of [...statuses, 'rejected'].entries()) insert.run(String(i), 'u'+i, i+1, status)
    const cells = await readOverview(db as unknown as AppDb, grid)
    expect(cells).toEqual([{ count: 3, level: 3, latitude: expect.any(Number), longitude: expect.any(Number) }])
    sqlite.exec("UPDATE danger_reports SET status='rejected' WHERE status='resolved'")
    expect((await readOverview(db as unknown as AppDb, grid))[0].count).toBe(2)
  } finally { sqlite.close() }
})

it('reuses regional aggregates without consulting D1 on a cache hit', async () => {
  const cells = [{ latitude: 35, longitude: 139, count: 2, level: 4 }]
  const match = vi.fn(async () => Response.json(cells))
  vi.stubGlobal('caches', { default: { match } })
  try {
    expect(await cachedOverview(overviewGrid(input)!, 'https://example.invalid')).toEqual(cells)
    expect(match).toHaveBeenCalledTimes(1)
  } finally { vi.unstubAllGlobals() }
})

it('keeps owner-only rows identical to the regular list across updates and filters', async () => {
  const database = createTestDatabase()
  const db = database.db as unknown as AppDb
  const repo = createDangerReportsRepo(db)
  try {
    const insert = database.sqlite.prepare(`INSERT INTO danger_reports
      (id,user_id,title,danger_type,danger_level,latitude,longitude,status,processed_image_keys,image_masked,created_at)
      VALUES (?, ?, 'test','traffic',3,?,140,?,'["p1"]',1,?)`)
    insert.run('edge', actor.id, 33.9999, 'pending', '2026-05-01')
    insert.run('outside', actor.id, 33.999, 'pending', '2026-05-02')
    insert.run('latest', actor.id, 35, 'pending', '2026-05-03')
    insert.run('public', actor.id, 35, 'approved', '2026-05-04')
    insert.run('other', 'other', 35, 'pending', '2026-05-05')
    const regular = await repo.list(actor, { bounds, ownerId: actor.id, statuses: ['pending'] })
    expect(regular.map(row => row.id)).toEqual(['latest', 'edge'])
    expect(await pendingForOverview(db, actor, bounds)).toEqual(regular)
    expect(await pendingForOverview(db, actor, bounds, 1)).toEqual(regular.slice(0, 1))
    database.sqlite.exec("UPDATE danger_reports SET status='approved' WHERE user_id='viewer'")
    expect(await pendingForOverview(db, actor, bounds)).toEqual([])
    await expect(pendingForOverview(db, actor, { ...bounds, minLng: 181 })).rejects.toThrow()
  } finally { database.sqlite.close() }
})

it('binds owner and viewport separately for every D1 read', async () => {
  const bind = vi.fn(() => ({ all: async () => ({ results: [] }) }))
  const prepare = vi.fn(() => ({ bind }))
  const db = { $client: { prepare } } as unknown as AppDb
  await pendingForOverview(db, actor, bounds, 4)
  await pendingForOverview(db, { ...actor, id: 'other' }, bounds, 2)
  expect(prepare).toHaveBeenCalledTimes(2)
  expect(bind.mock.calls).toEqual([
    ['viewer', 34, 36, 139, 141, 4],
    ['other', 34, 36, 139, 141, 2],
  ])
})

it('expires hot counts on the original deadline and never reuses a private response', async () => {
  vi.useFakeTimers()
  const grid = overviewGrid(input)!
  const origin = 'https://hot.invalid'
  const match = vi.fn(async () => Response.json(
    [{ latitude: 35, longitude: 139, count: ++version, level: 3 }],
    { headers: { 'X-Overview-Expires': String(Date.now() + 1000) } },
  ))
  let version = 0
  vi.stubGlobal('caches', { default: { match } })
  try {
    const first = await cachedOverview(grid, origin)
    expect((await overviewResponse(first, []).json()).reports).toEqual([])
    const mine = await overviewResponse(first, [{ id: 'secret' }]).json()
    expect(mine.reports).toEqual([{ id: 'secret' }])
    vi.advanceTimersByTime(999)
    const second = await cachedOverview(grid, origin)
    expect(await overviewResponse(second, []).json()).toEqual({ cells: first, reports: [] })
    expect(match).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect((await cachedOverview(grid, origin))[0].count).toBe(2)
    expect((await cachedOverview(grid, 'https://other.invalid'))[0].count).toBe(3)
    expect((await cachedOverview({ ...grid, east: grid.east + 1 }, origin))[0].count).toBe(4)
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  }
})

it.runIf(process.env.RUN_REPORT_LOAD_100K === '1')('measures actual report query on 100k synthetic rows', async () => {
  let query = ''
  let params: unknown[] = []
  const { db, sqlite } = createTestDatabase({ logger: {
    logQuery(text, args) { query = text; params = args },
  } })
  try {
    const insert = sqlite.prepare(`INSERT INTO danger_reports
      (id,user_id,title,danger_type,danger_level,latitude,longitude,status)
      VALUES (?, ?, 'synthetic','traffic',3,?,?,?)`)
    sqlite.transaction(() => {
      for (let i = 0; i < 100000; i++) {
        insert.run(String(i), 'u'+i, 34+Math.floor(i/1000)/100, 139+i%1000/1000, i%5 ? 'approved' : 'pending')
      }
    })()
    // Also verify an unanalyzed database, where the previous query preferred status.
    const prepared = vi.spyOn(sqlite, 'prepare')
    const privateStart = performance.now()
    for (let i = 0; i < 100; i++) {
      const rows = await pendingForOverview(db as unknown as AppDb, { ...actor, id: 'u'+i }, bounds)
      expect(rows.length).toBe(i % 5 ? 0 : 1)
    }
    const privateSql = prepared.mock.calls.at(-1)![0]
    prepared.mockRestore()
    const privatePlan = sqlite.prepare('EXPLAIN QUERY PLAN '+privateSql).all('u99', 34, 36, 139, 141, 100)
    console.info('100 owner lookups on 100k reports', { ms: performance.now() - privateStart, privatePlan })
    expect(JSON.stringify(privatePlan)).toContain('idx_dr_user')
    sqlite.exec('ANALYZE')
    const repo = createDangerReportsRepo(db as unknown as AppDb)
    const local = { minLng: 139.48, maxLng: 139.52, minLat: 34.02, maxLat: 34.06 }
    const times = []
    for (let i = 0; i < 12; i++) {
      const start = performance.now()
      const rows = await repo.list(actor, { bounds: local, statuses, limit: 2000 })
      if (i) times.push(performance.now()-start)
      expect(rows.length).toBe(160)
    }
    const plan = sqlite.prepare('EXPLAIN QUERY PLAN '+query).all(...params)
    console.info('100k viewport', { medianMs: times.sort((a,b) => a-b)[5], plan })
    expect(JSON.stringify(plan)).toContain('idx_dr_map_user')
    const cells = await readOverview(db as unknown as AppDb, overviewGrid(input)!)
    expect(cells.reduce((total,cell) => total+cell.count,0)).toBe(80000)
    console.info('Public aggregate cells', cells.length)
    expect(cells.length).toBeLessThanOrEqual(289)
  } finally { sqlite.close() }
}, 60000)
