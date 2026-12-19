// @vitest-environment node
import { expect, it, vi } from 'vitest'
import type { AppDb } from '@/lib/db/client'
import { createTestDatabase } from '@/lib/db/testing'
import { createDangerReportsRepo } from '@/lib/db/repos/danger-reports.repo'
import { cachedOverview, overviewGrid, readOverview } from '@/lib/db/repos/report-overview'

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
