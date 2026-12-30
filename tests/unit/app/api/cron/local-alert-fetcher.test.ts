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
  prefecture: '愛知県', city, category: 'suspicious', description, source_url: null, occurred_at: `2026-${occurred_at}:00.000Z`, ...rest,
})
const CITY = alert('名古屋市', '12-21T03:15', '集団下校中の小学生に、見知らぬ男が連続で肩をぶつける事案が発生した。')
const WARD = alert('名古屋市千種区', '12-21T03:15', '集団下校中の小学生に対し、男が連続で肩をぶつける事案が発生した。', { source_url: 'https://example.com/news' })
const ANOTHER = alert('半田市', '12-21T05:10', '公園で遊んでいた男児が、男に腕をつかまれる事案が発生した。')

describe('GET /api/cron/local-alert-fetcher', () => {
  let database: TestDatabase
  const rows = () => database.sqlite.prepare('select id, city, source_url, push_notified_at from local_safety_alerts order by occurred_at, city').all() as { id: string; city: string; source_url: string | null; push_notified_at: string | null }[]
  /** 集めた時刻を決めて動かす。保存した時刻(created_at)も、その時刻にする */
  const run = async (alerts: LocalAlertStorageInput[], collectedAt = '2026-12-21T12:01:00.000Z') => {
    vi.setSystemTime(collectedAt)
    mocks.fetchAlerts.mockResolvedValueOnce(alerts)
    const before = new Set(rows().map((row) => row.id))
    const response = await GET(request())
    for (const { id } of rows().filter((row) => !before.has(row.id))) database.sqlite.prepare('update local_safety_alerts set created_at = ? where id = ?').run(collectedAt, id)
    return { status: response.status, body: await response.json() }
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.stubEnv('CRON_SECRET', 'test-cron-secret')
    for (const method of ['info', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {})
    mocks.associate.mockResolvedValue({ checked: 0, matched: 0, unmatched: 0, failed: 0 })
    database = createTestDatabase()
    mocks.db.current = database.db
  })
  afterEach(() => { database.sqlite.close(); vi.unstubAllEnvs(); vi.useRealTimers(); vi.restoreAllMocks() })

  it('合言葉が違えば、集めも保存もしない', async () => {
    expect((await GET(request('wrong'))).status).toBe(401)
    expect(mocks.fetchAlerts).not.toHaveBeenCalled()
  })

  it('何も集まらなければ、保存先を読み書きせずに終わる', async () => {
    mocks.fetchAlerts.mockResolvedValueOnce([])
    mocks.db.current = null
    expect(await (await GET(request())).json()).toEqual({ fetched: 0, inserted: 0, skipped: 0 })
  })

  it('次の回に同じ事案が区までくわしく届いたら、行を増やさず、区と出典を書き足す。知らせた印は残す', async () => {
    expect((await run([CITY])).body).toMatchObject({ fetched: 1, inserted: 1, skipped: 0 })
    database.sqlite.exec("update local_safety_alerts set push_notified_at = '2026-12-21T14:00:00.000Z'")

    const { body } = await run([WARD, ANOTHER], '2026-12-21T15:01:00.000Z')

    expect(body).toMatchObject({ fetched: 2, inserted: 1, skipped: 1, completed: 1 })
    expect(rows()).toEqual([
      expect.objectContaining({ city: '名古屋市千種区', source_url: 'https://example.com/news', push_notified_at: '2026-12-21T14:00:00.000Z' }),
      expect.objectContaining({ city: '半田市', push_notified_at: null }),
    ])
  })

  it('同じ事案がもう一度届いても、行も通知も増えない', async () => {
    await run([WARD])
    expect((await run([WARD, CITY], '2026-12-21T15:01:00.000Z')).body).toMatchObject({ fetched: 2, inserted: 0, skipped: 2, completed: 0 })
    expect(rows()).toHaveLength(1)
  })

  it.each<[string, LocalAlertStorageInput, LocalAlertStorageInput]>([
    [
      '翌日の同じ時刻に、同じ手口で起きた',
      alert('知立市', '12-23T07:00', '12月23日午後4時頃、路上において自転車に乗った男が通行中の児童に唾を吐きかける事案が発生した。'),
      alert('知立市', '12-24T07:00', '12月24日午後4時頃、路上において自転車に乗った男が通行中の児童に唾を吐きかける事案が発生した。'),
    ],
    [
      '同じ言葉で、翌日また声をかけている',
      alert('名古屋市西区', '12-20T23:10', '登校中の女子生徒が、車に乗った男から「お菓子余ったからあげる。」と声をかけられる事案が発生した。'),
      alert('名古屋市西区', '12-21T23:00', '登校中の女子生徒が、車に乗った男から「お菓子余ったからあげる。」と声をかけられる事案が発生した。'),
    ],
    [
      '同じ市の別の町',
      alert('八王子市', '12-16T05:20', '大谷町の路上で、下校中の小学生女児が一眼レフカメラを持った男に写真を撮られたもの。'),
      alert('八王子市', '12-16T06:00', '館町の路上で、下校中の小学生女児が一眼レフカメラを持った男に写真を撮られたもの。'),
    ],
    [
      '同じ時刻・同じ短い言葉で、区が分かっているものと分からないもの',
      alert('横浜市', '12-21T07:00', '駅のホームで女子高校生が、スーツ姿の男に「かわいいね」と声をかけられ、体を触られた。'),
      alert('横浜市港北区', '12-21T07:00', '帰宅途中の女子高校生が、自転車の外国人風の男に「かわいいね」と声をかけられ、つきまとわれた。'),
    ],
  ])('別の事案は、あとから届いてもまとめて届いても、どちらも保存する: %s', async (_name, first, second) => {
    await run([first], '2026-12-25T00:01:00.000Z')
    expect((await run([second], '2026-12-25T03:01:00.000Z')).body).toMatchObject({ inserted: 1, completed: 0 })
    expect(rows()).toHaveLength(2)

    database.sqlite.exec('delete from local_safety_alerts')
    expect((await run([first, second], '2026-12-25T00:01:00.000Z')).body).toMatchObject({ inserted: 2 })
  })

  it('学区との結びつけは、新しい事案と、出典がはじめて分かった事案だけで行う(結びついたものを消さないため)', async () => {
    await run([CITY])
    await run([WARD, ANOTHER], '2026-12-21T15:01:00.000Z')
    const [first, second] = rows()
    expect(mocks.associate).toHaveBeenLastCalledWith([second.id, first.id])

    // 出典も市も分かっている事案の、区だけが分かったとき
    const known = alert('熊本市', '12-22T05:00', '徒歩で下校中の男児が、乗用車に乗った男から「乗れよ」と声をかけられる事案が発生しました。', { source_url: 'https://example.com/k' })
    await run([known], '2026-12-22T12:01:00.000Z')
    expect((await run([{ ...known, city: '熊本市東区' }], '2026-12-22T15:01:00.000Z')).body).toMatchObject({ inserted: 0, completed: 1 })
    expect(mocks.associate).toHaveBeenLastCalledWith([])
  })

  it('書き足しに失敗しても、新しい事案の保存と学区の結びつけは続ける', async () => {
    await run([CITY])
    database.sqlite.exec("create trigger broken before update of city on local_safety_alerts begin select raise(abort, 'temporary'); end")

    const { status, body } = await run([WARD, ANOTHER], '2026-12-21T15:01:00.000Z')

    expect({ status, ...body }).toMatchObject({ status: 200, inserted: 1, completed: 0 })
    expect(mocks.associate).toHaveBeenLastCalledWith([rows().find((row) => row.city === '半田市')?.id])
    expect(console.error).toHaveBeenCalled()
  })

  it('何とまとめたかと、書き足す前の内容を記録に残す', async () => {
    await run([CITY])
    await run([WARD], '2026-12-21T15:01:00.000Z')
    expect(console.info).toHaveBeenCalledWith('[local-alert-fetcher] duplicate', {
      kept: { prefecture: '愛知県', city: '名古屋市', occurred_at: CITY.occurred_at, description: CITY.description },
      dropped: { prefecture: '愛知県', city: '名古屋市千種区', occurred_at: WARD.occurred_at, description: WARD.description },
    })
  })

  it('別の事案でも、市も時刻も同じで表に入らなかったものは、中身を記録に残す', async () => {
    const blocked = { ...ANOTHER, city: CITY.city, occurred_at: CITY.occurred_at }
    const logged = { count: 1, alerts: [{ prefecture: '愛知県', city: '名古屋市', occurred_at: CITY.occurred_at, description: ANOTHER.description }] }
    await run([CITY])
    expect((await run([blocked, { ...ANOTHER, occurred_at: '2026-12-21T06:10:00.000Z' }], '2026-12-21T15:01:00.000Z')).body).toMatchObject({ inserted: 1, skipped: 1 })
    expect(console.warn).toHaveBeenLastCalledWith(expect.stringContaining('not saved'), logged)

    // 同じ回にまとめて届いたときは、あとの方が入らない
    database.sqlite.exec('delete from local_safety_alerts')
    expect((await run([CITY, blocked])).body).toMatchObject({ inserted: 1, skipped: 1 })
    expect(console.warn).toHaveBeenLastCalledWith(expect.stringContaining('not saved'), logged)
  })
})
