// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { createTestDatabase, type TestDatabase } from '@/lib/db/testing'

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(), send: vi.fn(), db: { current: null as unknown },
  /** Upstash の代わり。枠ごとに使った数。断った分は数えない(本物と同じ) */
  used: new Map<string, number>(), failing: '',
}))
vi.mock('@/lib/auth/actor', () => ({ getActor: mocks.getActor }))
vi.mock('@/lib/db/client', () => ({ getDb: () => mocks.db.current }))
vi.mock('@/lib/email/operator-mail', async (original) => ({ ...(await original<object>()), sendAbuseReportNotification: mocks.send }))
vi.mock('@upstash/redis', () => ({ Redis: class {} }))
vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow = (tokens: number) => tokens
    constructor(private readonly options: { prefix: string; limiter: number }) {}
    async limit(id: string) {
      const key = `${this.options.prefix}:${id}`
      if (mocks.failing && key.includes(mocks.failing)) throw new Error('E_UPSTASH')
      const used = mocks.used.get(key) ?? 0
      if (used >= this.options.limiter) return { success: false, reset: Date.now() + 1000 }
      mocks.used.set(key, used + 1)
      return { success: true, reset: 0 }
    }
  },
}))

import { POST } from '@/app/api/abuse-report/route'

const postId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
const send = (target_report_id: string, rest: object = {}) =>
  POST(new NextRequest('https://app.example/api/abuse-report', { method: 'POST', body: JSON.stringify({ target_report_id, ...rest }) }))
const signIn = (id: string) => mocks.getActor.mockResolvedValue({ kind: 'user', id, email: null, isAdmin: false })

describe('POST /api/abuse-report', () => {
  let database: TestDatabase
  const saved = () => (database.sqlite.prepare('select count(*) as n from report_flags').get() as { n: number }).n

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.used.clear()
    mocks.failing = ''
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://example.invalid')
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test-token')
    database = createTestDatabase()
    mocks.db.current = database.db
    const insert = database.sqlite.prepare("insert into danger_reports (id, user_id, title, danger_type, danger_level, latitude, longitude, status) values (?, ?, 'Report', 'traffic', 3, 35, 139, 'published')")
    for (let index = 0; index < 40; index += 1) insert.run(postId(index), `author-${index}`)
    signIn('user-1')
    mocks.send.mockResolvedValue({ status: 'sent' })
    for (const method of ['info', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {})
  })
  afterEach(() => { database.sqlite.close(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

  it('最初の通報だけを運営にメールする。同じ投稿をもう一度通報しても、受け付けた返事だけを返す', async () => {
    for (let times = 0; times < 10; times += 1) {
      const response = await send(postId(1), { reason: '広告です' })
      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ success: true })
    }
    expect(mocks.send).toHaveBeenCalledTimes(1)
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ targetReportId: postId(1), reporterUserId: 'user-1', reason: '広告です' }))
    expect(saved()).toBe(1)
  })

  it('1人のメールは5通まで。まとめて届いても同じ。超えた分も通報は残し、ほかの人の通報はすぐ届く', async () => {
    const responses = await Promise.all(Array.from({ length: 12 }, (_, index) => send(postId(index))))
    expect(responses.every(({ status }) => status === 200)).toBe(true)
    expect(mocks.send).toHaveBeenCalledTimes(5)
    expect(saved()).toBe(12)

    signIn('user-2')
    await send(postId(1))
    expect(mocks.send).toHaveBeenCalledTimes(6)
  })

  it('全体のメールは20通まで。超えた分も通報は残す', async () => {
    for (let person = 0; person < 30; person += 1) {
      signIn(`person-${person}`)
      expect((await send(postId(1))).status).toBe(200)
    }
    expect(mocks.send).toHaveBeenCalledTimes(20)
    expect(saved()).toBe(30)
  })

  it('投稿を消すと通報の行も消えるが、送った数は戻らない', async () => {
    for (let index = 0; index < 12; index += 1) {
      await send(postId(index))
      database.sqlite.prepare('delete from danger_reports where id = ?').run(postId(index))
    }
    expect(saved()).toBe(0)
    expect(mocks.send).toHaveBeenCalledTimes(5)
  })

  it('送った数を数えられないときは、メールを送る', async () => {
    mocks.failing = 'mail'
    expect((await send(postId(1))).status).toBe(200)
    expect(mocks.send).toHaveBeenCalledTimes(1)
  })

  it('メールに失敗しても、通報は受け付ける', async () => {
    mocks.send.mockResolvedValue({ status: 'failed', error: 'E_TEST' })
    expect((await send(postId(1))).status).toBe(200)
    expect(saved()).toBe(1)
    expect(console.error).toHaveBeenCalled()
  })

  it('ログインしていない・ない投稿・回数が多すぎるときは、残さず、メールもしない', async () => {
    expect((await send(postId(99))).status).toBe(404)
    expect((await send('not-a-uuid')).status).toBe(400)
    for (const key of mocks.used.keys()) mocks.used.set(key, 60)
    expect((await send(postId(1))).status).toBe(429)
    mocks.getActor.mockResolvedValue({ kind: 'anon' })
    expect((await send(postId(1))).status).toBe(401)
    expect(mocks.send).not.toHaveBeenCalled()
    expect(saved()).toBe(0)
  })
})
