// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { createTestDatabase, type TestDatabase } from '@/lib/db/testing'

const mocks = vi.hoisted(() => ({ send: vi.fn(), db: { current: null as unknown } }))
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => ({ env: {} }) }))
vi.mock('@/lib/db/client', () => ({ getDb: () => mocks.db.current }))
vi.mock('@/lib/email/operator-mail', () => ({ sendOperatorEmail: mocks.send, sendOperatorAlert: vi.fn() }))

import { GET } from '@/app/api/cron/daily-ops-report/route'

const HOUR_MS = 60 * 60 * 1000
const request = () => new NextRequest('http://localhost/api/cron/daily-ops-report', { headers: { authorization: 'Bearer test-cron-secret' } })

describe('GET /api/cron/daily-ops-report: 通報された投稿', () => {
  let database: TestDatabase
  const addPost = (id: string) => database.sqlite.prepare("insert into danger_reports (id, user_id, title, danger_type, danger_level, latitude, longitude, status) values (?, ?, 'Report', 'traffic', 3, 35, 139, 'published')").run(id, `author-of-${id}`)
  const flag = (post: string, person: string, hoursAgo: number) => database.sqlite.prepare('insert into report_flags (id, reporter_user_id, target_report_id, created_at) values (?, ?, ?, ?)').run(`${post}-${person}`, person, post, new Date(Date.now() - hoursAgo * HOUR_MS).toISOString())

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('CRON_SECRET', 'test-cron-secret')
    mocks.send.mockResolvedValue({ status: 'sent' })
    database = createTestDatabase()
    mocks.db.current = database.db
  })
  afterEach(() => { database.sqlite.close(); vi.unstubAllEnvs() })

  const link = (post: string) => `https://path-guardian.com/map?reportId=${post}`

  it('通報された投稿を、件数の多い順(同じなら新しい順)に本文へ載せる。前の日のレポートが届かなかったときのため、48時間分を載せる', async () => {
    for (const post of ['once-early', 'once-late', 'twice', 'yesterday', 'old']) addPost(post)
    flag('once-early', 'a', 9); flag('once-late', 'a', 1); flag('twice', 'a', 20); flag('twice', 'b', 21); flag('yesterday', 'a', 47); flag('old', 'a', 49)

    expect((await GET(request())).status).toBe(200)

    const { text } = mocks.send.mock.calls[0][0]
    expect(text).toContain('- 不適切投稿の通報: 4 件\n')
    expect(text).toContain(`48時間に通報された投稿(前の日の分も入ります):\n  - 2 件 ${link('twice')}\n  - 1 件 ${link('once-late')}\n  - 1 件 ${link('once-early')}\n  - 1 件 ${link('yesterday')}\n- お問い合わせ`)
  })

  it('通報がなければ、投稿の行は出さない', async () => {
    await GET(request())
    expect(mocks.send.mock.calls[0][0].text).toContain('- 不適切投稿の通報: 0 件\n- お問い合わせ')
  })

  it('1人がたくさん通報しても、どの投稿かがすべて分かる', async () => {
    for (let index = 0; index < 60; index += 1) { addPost(`post-${index}`); flag(`post-${index}`, 'a', 1) }
    await GET(request())
    const { text } = mocks.send.mock.calls[0][0]
    for (let index = 0; index < 60; index += 1) expect(text).toContain(`${link(`post-${index}`)}\n`)
  })
})
