import { createServer } from 'node:http'
import { Socket } from 'node:net'
import { freemem } from 'node:os'
import { resolve } from 'node:path'
import { MessageChannel, Worker } from 'node:worker_threads'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { createTestDatabase } from '@/lib/db/testing'

export async function runMapLoopback(
  mode: string,
  test: { actor: () => Promise<unknown>; db: () => unknown },
  loadRoute: () => Promise<typeof import('@/app/api/reports/route')>,
) {
  assert.ok(['smoke', 'burst', 'live'].includes(mode))
  const connections = mode === 'smoke' ? 100 : 1000
  const depth = 100
  const users = connections * depth
  const nonce = randomUUID()
  const path = '/api/reports?overview=1&status=approved,published,resolved,pending&minLng=139&maxLng=141&minLat=34&maxLat=36'
  const { sqlite, db } = createTestDatabase()
  const server = createServer({ requestTimeout: 120000, keepAliveTimeout: 120000 })
  const arrival = new Float64Array(users)
  const times: number[] = []
  const waiting = new Map<number, (user: unknown) => void>()
  const { port1, port2 } = new MessageChannel()
  let entered = 0, finished = 0, inFlight = 0, peak = 0, peakMiB = 0, dbCalls = 0, blocked = 0
  let stopped = false
  let client: Worker | undefined
  let fail!: (error: Error) => void
  const result = new Promise<{ received: number; connected: number }>((complete, reject) => {
    fail = reject
    server.on('error', reject)
    server.on('clientError', reject)
    server.once('listening', () => {
      const address = server.address()
      if (!address || typeof address === 'string' || address.address !== '127.0.0.1') {
        reject(Error('Loopback binding required'))
        return
      }
      client = new Worker(resolve(process.cwd(), 'tests/unit/app/api/map-loopback-client.cjs'), {
        workerData: { connections, depth, port: address.port, nonce, path },
        env: {}, execArgv: [],
      })
      client.once('error', reject)
      client.once('message', complete)
      client.once('exit', code => reject(Error('Client exited: ' + code)))
    })
  })
  let previousRss = 0
  let collections = 0
  const start = performance.now()
  function guard() {
    const rss = process.memoryUsage.rss() / 1048576
    peakMiB = Math.max(peakMiB, rss)
    // Native SQLite statements add memory outside V8's heap. Include reclamation
    // time in the measurements without gating admission or waiting on other requests.
    if (finished && global.gc && rss > previousRss + 160) {
      global.gc()
      collections++
      previousRss = process.memoryUsage.rss() / 1048576
    }
    if (blocked || peakMiB > 1700 || freemem() < 768 * 1048576 || performance.now() - start > 120000) {
      stopped = true
      fail(Error('Resource limit: ' + JSON.stringify({ entered, finished, peakMiB, blocked, collections, freeMiB: freemem()/1048576 })))
    }
  }
  const deadline = setTimeout(() => fail(Error('Timed out: ' + JSON.stringify({ entered, finished }))), 120000)
  const deny = (): never => { blocked++; throw Error('Outbound network disabled') }
  const originalFetch = globalThis.fetch
  const originalConnect = Socket.prototype.connect
  globalThis.fetch = deny
  Socket.prototype.connect = deny
  try {
    if (freemem() < 1300 * 1048576) throw Error('Insufficient free memory to start the loopback test')
    const { GET } = await loadRoute()
    sqlite.exec(`INSERT INTO danger_reports (id,user_id,title,danger_type,danger_level,latitude,longitude,status)
      VALUES ('one','author','public','traffic',3,35,140,'approved'),
             ('two','u0','private','traffic',2,35,140,'pending')`)
    // SQLite allocates native memory for each prepare. Keep one read-only
    // statement for the fixed private query. Bind and execute for every user.
    const prepare = sqlite.prepare.bind(sqlite)
    let lastQuery = ''
    let statement: ReturnType<typeof prepare> | undefined
    let reused = 0
    sqlite.prepare = ((query: string) => {
      if (statement && query === lastQuery) {
        reused++
        return statement
      }
      const next = prepare(query)
      if (next.reader && next.readonly && query.includes('INDEXED BY idx_dr_user')) {
        lastQuery = query
        statement = next
      }
      return next
    }) as typeof sqlite.prepare
    test.db = () => { dbCalls++; return db }
    // One independent async auth completion per request. No promise chain, batch or semaphore.
    let currentViewer = -1
    test.actor = () => {
      const id = currentViewer
      return new Promise(resolveActor => {
        waiting.set(id, resolveActor)
        if (mode === 'live') port2.postMessage(id)
      })
    }
    // Enqueue every completion without waiting for responses. Message events allow
    // the socket layer to flush writes and reclaim completed requests between callbacks.
    port1.on('message', (id: number) => {
      const resume = waiting.get(id)
      waiting.delete(id)
      if (!stopped) resume?.({ kind: 'user', id: 'u' + id, isAdmin: false, email: null })
    })
    const url = new URL(path, 'http://127.0.0.1').href
    const request = new Request(url)
    server.on('request', (incoming, outgoing) => {
      if (stopped) return
      const id = Number(incoming.headers['x-viewer'])
      if (incoming.method !== 'GET' || incoming.url !== path || incoming.headers['x-run'] !== nonce ||
          !Number.isInteger(id) || id < 0 || id >= users || arrival[id]) {
        fail(Error('Unexpected HTTP request'))
        return
      }
      arrival[id] = performance.now()
      peak = Math.max(peak, ++inFlight)
      currentViewer = id
      // The real route reads only request.url. Identity is captured synchronously in getActor.
      GET(request).then(async response => {
        if (stopped) return
        const body = Buffer.from(await response.arrayBuffer())
        outgoing.writeHead(response.status, {
          'Content-Length': body.length,
          'Cache-Control': response.headers.get('cache-control') ?? '',
          'Content-Type': 'application/json',
        })
        outgoing.end(body)
        times.push(performance.now() - arrival[id])
        inFlight--
        if (++finished % 1000 === 0) guard()
      }).catch(fail)
      if (++entered % 1000 === 0) guard()
      if (!stopped && entered === users && mode !== 'live') {
        if (waiting.size !== users || finished !== 0) return fail(Error('Incomplete barrier'))
        console.info('All HTTP handlers pending', { entered, finished, peakMiB })
        for (const viewer of waiting.keys()) port2.postMessage(viewer)
      }
    })
    server.listen({ host: '127.0.0.1', port: 0, backlog: 2048 })
    const stats = await result
    times.sort((a, b) => a-b)
    console.info('Map loopback', { mode, ...stats, entered, finished, peak, peakMiB, dbCalls, reused, blocked, collections,
      handlerP95Ms: times[Math.ceil(users * .95) - 1] })
    assert.equal(stats.connected, connections)
    assert.equal(stats.received, users)
    assert.equal(finished, users)
    assert.equal(inFlight, 0)
    assert.equal(blocked, 0)
    assert.equal(waiting.size, 0)
    assert.ok(dbCalls >= users + 1)
    assert.equal(reused, users - 1)
    if (mode !== 'live') assert.equal(peak, users)
  } finally {
    stopped = true
    port1.close()
    port2.close()
    waiting.clear()
    clearTimeout(deadline)
    server.closeAllConnections()
    if (server.listening) await new Promise<void>(closed => server.close(() => closed()))
    await client?.terminate()
    test.db = () => { throw Error('DB closed') }
    test.actor = () => { throw Error('Run finished') }
    sqlite.close()
    globalThis.fetch = originalFetch
    Socket.prototype.connect = originalConnect
  }
}
