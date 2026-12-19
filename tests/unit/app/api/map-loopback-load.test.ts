// @vitest-environment node
import { it, vi } from 'vitest'
import { runMapLoopback } from './map-loopback-run'

const test = vi.hoisted(() => ({
  actor: () => { throw Error('Missing test actor') },
  db: () => { throw Error('Missing test DB') },
} as { actor: () => Promise<unknown>; db: () => unknown }))
vi.mock('@/lib/db/client', () => ({ getDb: () => test.db() }))
vi.mock('@/lib/auth/actor', () => ({ getActor: () => test.actor() }))
vi.mock('@/lib/db/repos/notifications.repo', () => ({}))
vi.mock('@/lib/geocoding/gsi-reverse-geocode', () => ({}))
vi.mock('@/lib/upstash-rate-limiter', () => ({}))

const mode = process.env.RUN_MAP_LOOPBACK
it.runIf(['smoke', 'burst', 'live'].includes(mode ?? ''))('serves a single pipelined HTTP burst on loopback', async () => {
  await runMapLoopback(mode!, test, () => import('@/app/api/reports/route'))
}, 140000)
