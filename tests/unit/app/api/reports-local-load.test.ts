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
  const { GET, POST } = await import('@/app/api/reports/route')
  const body = JSON.stringify({
    title: 'Crosswalk', danger_type: 'traffic', danger_level: 3,
    latitude: 35, longitude: 139, prefecture: '東京都', route_context_name: 'School route',
  })
  const { db, sqlite } = createTestDatabase()
  getDb.mockReturnValue(db)
  return { blocked, GET, POST, sqlite, body }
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

it.runIf(process.env.RUN_MAP_BURST_100K === '1')('holds 100k map GETs at auth, then drains 100 at a time', async () => {
  const { GET, blocked, sqlite } = await setupReports()
  const users = 100_000
  const batch = 100
  const gates = Array.from({ length: users / batch }, () => {
    let release!: () => void
    const ready = new Promise<void>(resolve => { release = resolve })
    return { ready, release }
  })
  let entered = 0
  let done = 0
  let aborted = false
  let misses = 0
  let hits = 0
  let dbCalls = 0
  let peakRss = 0
  let expires = 0
  let cached: string | undefined
  const start = performance.now()
  const latency: number[] = []
  const queued: number[] = []
  const statuses: Record<number, number> = {}
  const pending: Promise<void>[] = []
  const request = new Request('https://example.invalid/api/reports?overview=1&status=approved,published,resolved,pending&minLng=139&maxLng=141&minLat=34&maxLat=36')
  function guard() {
    peakRss = Math.max(peakRss, process.memoryUsage.rss())
    if (blocked.mock.calls.length || peakRss > 1024 ** 3 || performance.now() - start > 180000) {
      throw new Error('Map burst exceeded network, memory or time guard')
    }
  }
  try {
    sqlite.exec(`INSERT INTO danger_reports (id,user_id,title,danger_type,danger_level,latitude,longitude,status)
      VALUES ('one','author','public','traffic',3,35,140,'approved'),
             ('two','u0','private','traffic',2,35,140,'pending')`)
    vi.stubGlobal('caches', { default: {
      async match() {
        if (!cached || performance.now() >= expires) { misses++; return undefined }
        hits++
        return new Response(cached)
      },
      async put(_key: Request, response: Response) {
        if (response.headers.get('cache-control') !== 'public, max-age=30') throw new Error('Missing cache TTL')
        cached = await response.text()
        expires = performance.now() + 30_000
      },
    } })
    getActor.mockImplementation(async () => {
      const id = entered++
      await gates[Math.floor(id / batch)].ready
      if (aborted) throw new Error('Load run stopped')
      return { kind: 'user', id: 'u' + id, isAdmin: false, email: null }
    })
    // GET reads only the URL. Share the immutable request and isolate the actor per invocation.
    const releasedAt: number[] = []
    for (let i = 0; i < users; i++) {
      const before = performance.now()
      pending.push(GET(request).then(async response => {
        const payload = await response.json()
        const end = performance.now()
        statuses[response.status] = (statuses[response.status] ?? 0) + 1
        if (payload.cells?.[0]?.count !== 1 || payload.reports?.length !== (i === 0 ? 1 : 0)
            || (i === 0 && payload.reports[0].id !== 'two') || response.headers.get('cache-control') !== 'private, no-store') {
          throw new Error('Unexpected public aggregate or private report exposure')
        }
        queued.push(end - before)
        latency.push(end - releasedAt[Math.floor(i / batch)])
        done++
      }))
      if (i % 1000 === 0) guard()
    }
    expect(entered).toBe(users)
    expect(done).toBe(0)
    console.info('Pending map handlers', entered)
    for (const [i, gate] of gates.entries()) {
      releasedAt[i] = performance.now()
      gate.release()
      await Promise.all(pending.slice(i * batch, (i + 1) * batch))
      dbCalls += getDb.mock.calls.length
      getDb.mockClear()
      guard()
      await new Promise<void>(resolve => setImmediate(resolve))
    }
    const seconds = (performance.now() - start) / 1000
    const p95 = (values: number[]) => values.sort((a,b) => a-b)[94999]
    const memoryHits = users - hits - misses
    console.info('Map burst', { statuses, seconds, memoryHits, hits, misses, dbCalls, peakMiB: peakRss / 1024 ** 2,
      p95IncludingWaitMs: p95(queued), p95AfterReleaseMs: p95(latency), networkAttempts: blocked.mock.calls.length })
    expect(done).toBe(users)
    expect(statuses).toEqual({ 200: users })
    expect(memoryHits).toBeGreaterThan(0)
    expect(misses).toBeGreaterThan(0)
    expect(dbCalls).toBe(users + misses)
    expect(misses).toBeLessThanOrEqual(batch * Math.ceil(seconds / 30))
    expect(JSON.parse(cached!)).toEqual([{ latitude: expect.any(Number), longitude: expect.any(Number), count: 1, level: 3 }])
    expect(blocked).not.toHaveBeenCalled()
  } finally {
    aborted = true
    for (const gate of gates) gate.release()
    await Promise.allSettled(pending)
    sqlite.close()
  }
}, 210000)
