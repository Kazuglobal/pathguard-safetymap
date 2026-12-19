// @vitest-environment node
import { Socket } from 'node:net'
import { afterEach, expect, it, vi } from 'vitest'
import { createTestDatabase } from '@/lib/db/testing'

const { getDb, getActor, notify } = vi.hoisted(() => ({
  getDb: vi.fn(), getActor: vi.fn(), notify: vi.fn(),
}))
vi.mock('@/lib/db/client', () => ({ getDb }))
vi.mock('@/lib/auth/actor', () => ({ getActor }))
vi.mock('@/lib/db/repos/notifications.repo', () => ({ createRouteReportNotification: notify }))
vi.mock('@/lib/geocoding/gsi-reverse-geocode', () => ({
  withGsiAddressFallback: (input: unknown) => input,
}))
vi.mock('@/lib/upstash-rate-limiter', async (original) => ({
  ...await original<typeof import('@/lib/upstash-rate-limiter')>(),
  checkApiRateLimit: async () => ({ success: true }),
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function setupReports() {
  const blocked = vi.fn((): never => { throw new Error('Network disabled') })
  vi.stubGlobal('fetch', blocked)
  vi.spyOn(Socket.prototype, 'connect').mockImplementation(blocked)
  const { POST } = await import('@/app/api/reports/route')
  const body = JSON.stringify({
    title: 'Crosswalk', danger_type: 'traffic', danger_level: 3,
    latitude: 35, longitude: 139, prefecture: '東京都', route_context_name: 'School route',
  })
  const { db, sqlite } = createTestDatabase()
  getDb.mockReturnValue(db)
  return { blocked, POST, sqlite, body }
}

it('enforces rolling report quotas across bursts of identical submissions', async () => {
  const { blocked, POST, sqlite, body } = await setupReports()
  try {
    const actor = { kind: 'user', id: 'owner', email: null, isAdmin: false }
    const times: number[] = []
    const statuses: number[] = []
    async function burst(count: number, accepted: number, user = actor) {
      getActor.mockResolvedValue(user)
      const results = await Promise.all(Array.from({ length: count }, async () => {
        const request = new Request('https://example.invalid/api/reports', { method: 'POST', body })
        const start = performance.now()
        const response = await POST(request)
        times.push(performance.now() - start)
        statuses.push(response.status)
        if (response.status === 429) {
          expect(Number(response.headers.get('Retry-After'))).toBeGreaterThan(0)
        }
        return response.status
      }))
      expect(blocked).not.toHaveBeenCalled()
      expect(results.filter(s => s === 201)).toHaveLength(accepted)
      expect(results.filter(s => s === 429)).toHaveLength(count - accepted)
      expect(notify).toHaveBeenCalledTimes(statuses.filter(s => s === 201).length)
    }

    await burst(1, 1)
    await burst(8, 8)
    await burst(4, 1)
    await burst(1, 1, { ...actor, id: 'other' })

    // Age only the owner's ten entries and bring their daily total to 49.
    sqlite.exec("UPDATE report_create_history SET created_at = unixepoch() - 7200 WHERE user_id = 'owner'")
    const seed = sqlite.prepare("INSERT INTO report_create_history (report_id,user_id,created_at) VALUES (?, 'owner', unixepoch() - 7200)")
    for (let i = 0; i < 39; i++) seed.run(`seed-${i}`)
    await burst(4, 1)
    const history = sqlite.prepare("SELECT count(*) AS n FROM report_create_history WHERE user_id = 'owner'")
    expect(history.get()).toEqual({ n: 50 })
    sqlite.exec("UPDATE report_create_history SET created_at = unixepoch() - 86401 WHERE user_id = 'owner'")
    await burst(1, 1)
    expect(history.get()).toEqual({ n: 1 })
    expect(sqlite.prepare('SELECT count(*) AS n FROM danger_reports').get()).toEqual({ n: 13 })
    expect(sqlite.prepare('SELECT count(*) AS n FROM user_points').get()).toEqual({ n: 0 })
    times.sort((a, b) => a - b)
    console.info('Local POST /api/reports', {
      requests: times.length, created: statuses.filter(s => s === 201).length,
      limited: statuses.filter(s => s === 429).length, notifications: notify.mock.calls.length,
      networkAttempts: blocked.mock.calls.length, p95Ms: times[Math.ceil(times.length * 0.95) - 1],
    })
  } finally {
    sqlite.close()
  }
}, 10_000)

it.runIf(process.env.RUN_REPORT_LOAD_100K === '1')('accepts one report per 100,000 distinct users', async () => {
  const { blocked, POST, sqlite, body } = await setupReports()
  const users = 100_000
  const batchSize = 100
  const times: number[] = []
  const statuses: Record<number, number> = {}
  let nextId = 0
  let notifications = 0
  let peakRss = 0
  getActor.mockImplementation(async () => ({
    kind: 'user', id: `load-${++nextId}`, email: null, isAdmin: false,
  }))
  const start = performance.now()
  try {
    for (let offset = 0; offset < users; offset += batchSize) {
      await Promise.all(Array.from({ length: batchSize }, async () => {
        const request = new Request('https://example.invalid/api/reports', { method: 'POST', body })
        const before = performance.now()
        const { status } = await POST(request)
        times.push(performance.now() - before)
        statuses[status] = (statuses[status] ?? 0) + 1
      }))
      notifications += notify.mock.calls.length
      // Release mock arguments and results after each batch.
      notify.mockClear()
      getActor.mockClear()
      getDb.mockClear()
      peakRss = Math.max(peakRss, process.memoryUsage.rss())
      if (blocked.mock.calls.length || peakRss > 1024 ** 3 || performance.now() - start > 240_000) {
        throw new Error(`Load guard stopped after ${times.length} requests, RSS ${peakRss}, network attempts ${blocked.mock.calls.length}`)
      }
      if (times.length % 10_000 === 0) console.info('Completed', times.length, statuses)
      await new Promise<void>(resolve => setImmediate(resolve))
    }
    const seconds = (performance.now() - start) / 1000
    times.sort((a, b) => a - b)
    const counts = sqlite.prepare(`
      SELECT count(*) AS reports, count(DISTINCT user_id) AS authors,
        (SELECT count(*) FROM report_create_history) AS history,
        (SELECT count(*) FROM user_points) AS rewards
      FROM danger_reports
    `).get()
    console.info('Local POST /api/reports 100k', {
      batchSize, statuses, notifications, counts, networkAttempts: blocked.mock.calls.length,
      seconds, requestsPerSecond: times.length / seconds, peakRssMiB: peakRss / 1024 ** 2,
      p50Ms: times[49_999], p95Ms: times[94_999], p99Ms: times[98_999],
    })
    expect(blocked).not.toHaveBeenCalled()
    expect(statuses).toEqual({ 201: users })
    expect(notifications).toBe(users)
    expect(counts).toEqual({ reports: users, authors: users, history: users, rewards: 0 })
  } finally {
    sqlite.close()
  }
}, 260_000)
