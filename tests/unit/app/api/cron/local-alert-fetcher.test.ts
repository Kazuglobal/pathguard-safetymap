import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

import { createTestDatabase, type TestDatabase } from '@/lib/db/testing'
import type { LocalAlertStorageInput } from '@/lib/local-alert-fetcher'

const mocks = vi.hoisted(() => ({ fetchAlerts: vi.fn(), associate: vi.fn(), db: { current: null as unknown } }))
vi.mock('@/lib/local-alert-fetcher', () => ({ fetchLocalAlertsFromGemini: mocks.fetchAlerts }))
vi.mock('@/lib/local-alert-district-association', () => ({ associateLocalAlertDistricts: mocks.associate }))
vi.mock('@/lib/db/client', () => ({ getDb: () => mocks.db.current }))

import { GET } from '@/app/api/cron/local-alert-fetcher/route'

const request = (token = 'test-cron-secret') => new NextRequest('http://localhost/api/cron/local-alert-fetcher', { headers: { authorization: `Bearer ${token}` } })
const alert = (city: string, occurred_at: string, description: string, rest: Partial<LocalAlertStorageInput> = {}): LocalAlertStorageInput => ({
  prefecture: '愛知県', city, category: 'suspicious', description, source_url: null, occurred_at, ...rest,
})
const CITY = alert('名古屋市', '2026-12-21T03:15:00.000Z', '集団下校中の小学生に、見知らぬ男が連続で肩をぶつける事案が発生した。')
const WARD = alert('名古屋市千種区', '2026-12-21T03:15:00.000Z', '集団下校中の小学生に対し、男が連続で肩をぶつける事案が発生した。', { source_url: 'https://example.com/news' })
const ANOTHER = alert('半田市', '2026-12-21T05:10:00.000Z', '公園で遊んでいた男児が、男に腕をつかまれる事案が発生した。')

describe('GET /api/cron/local-alert-fetcher', () => {
  let database: TestDatabase
  const rows = () => database.sqlite.prepare('select id, city, source_url, push_notified_at from local_safety_alerts order by occurred_at').all() as { id: string; city: string; source_url: string | null; push_notified_at: string | null }[]
  const run = async (alerts: LocalAlertStorageInput[]) => {
    mocks.fetchAlerts.mockResolvedValueOnce(alerts)
    const response = await GET(request())
    return { status: response.status, body: await response.json() }
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('CRON_SECRET', 'test-cron-secret')
    vi.spyOn(console, 'info').mockImplementation(() => {})
    mocks.associate.mockResolvedValue({ checked: 0, matched: 0, unmatched: 0, failed: 0 })
    database = createTestDatabase()
    mocks.db.current = database.db
  })
  afterEach(() => { database.sqlite.close(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

  it('合言葉が違えば、集めも保存もしない', async () => {
    expect((await GET(request('wrong'))).status).toBe(401)
    expect(mocks.fetchAlerts).not.toHaveBeenCalled()
  })

  it('何も集まらなければ、保存先に触らずに終わる', async () => {
    mocks.db.current = null
    expect(await run([])).toEqual({ status: 200, body: { fetched: 0, inserted: 0, skipped: 0 } })
  })

  it('次の回に同じ事案が区までくわしく届いたら、行を増やさず、区と出典を書き足す。知らせた印は残す', async () => {
    expect((await run([CITY])).body).toMatchObject({ fetched: 1, inserted: 1, skipped: 0 })
    database.sqlite.exec("update local_safety_alerts set push_notified_at = '2026-12-21T04:00:00.000Z'")

    const { body } = await run([WARD, ANOTHER])

    expect(body).toMatchObject({ fetched: 2, inserted: 1, skipped: 1, completed: 1 })
    expect(rows()).toEqual([
      expect.objectContaining({ city: '名古屋市千種区', source_url: 'https://example.com/news', push_notified_at: '2026-12-21T04:00:00.000Z' }),
      expect.objectContaining({ city: '半田市', push_notified_at: null }),
    ])
  })

  it('学区との結びつけは、新しい事案と、出典か市区町村がはじめて分かった事案だけで行う(結びついたものを消さないため)', async () => {
    await run([CITY])
    await run([WARD, ANOTHER])
    const [first, second] = rows()
    expect(mocks.associate).toHaveBeenLastCalledWith([second.id, first.id])

    // 出典も市も分かっている事案の区だけが分かったとき
    const known = alert('熊本市', '2026-12-22T05:00:00.000Z', '徒歩で下校中の男児が、乗用車に乗った男から「乗れよ」と声をかけられた。', { source_url: 'https://example.com/k' })
    await run([known])
    expect((await run([{ ...known, city: '熊本市東区' }])).body).toMatchObject({ inserted: 0, completed: 1 })
    expect(mocks.associate).toHaveBeenLastCalledWith([])
  })

  it('同じ事案がもう一度そのまま届いても、行も通知も増えない', async () => {
    await run([WARD])
    expect((await run([WARD, CITY])).body).toMatchObject({ fetched: 2, inserted: 0, skipped: 2, completed: 0 })
    expect(rows()).toHaveLength(1)
  })

  it('何とまとめたかを記録に残す(まちがってまとめていないかを、あとから確かめるため)', async () => {
    await run([CITY])
    const [{ id }] = rows()
    await run([WARD])
    expect(console.info).toHaveBeenCalledWith('[local-alert-fetcher] duplicate', expect.objectContaining({ of: id, city: '名古屋市千種区', description: WARD.description }))
  })
})
