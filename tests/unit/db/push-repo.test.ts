import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Actor } from '@/lib/db/authz'
import type { AppDb } from '@/lib/db/client'
import { D1_MAX_BOUND_PARAMETERS } from '@/lib/db/d1-limits'
import { createDangerReportsRepo } from '@/lib/db/repos/danger-reports.repo'
import { createPushRepo } from '@/lib/db/repos/push.repo'
import { dangerReports } from '@/lib/db/schema'
import { createTestDatabase, type TestDatabase } from '@/lib/db/testing'

const service: Actor = { kind: 'service' }
const owner: Actor = { kind: 'user', id: 'user-1', email: null, isAdmin: false }
const admin: Actor = { kind: 'user', id: 'admin-1', email: null, isAdmin: true }

describe('danger report push D1 repository', () => {
  it('受信条件は端末ごとに部分更新し、地域同期時にも維持する。週次は明示的な購読が必要', async () => {
    const repo = createPushRepo(database.db as unknown as AppDb)
    const endpoint = "https://push.example.test/1"
    await repo.upsertSubscription(owner, { endpoint, p256dh: "test", auth: "test" })
    expect(await repo.listSubscriptions(service, { preference: "weekly_digest" })).toEqual([])
    await repo.patchSubscription(owner, endpoint, { preferences: {
      weekly_digest: true, report_filter: { routeIds: ["a"], period: "school", types: ["traffic"] },
    } })
    await repo.patchSubscription(owner, endpoint, { preferences: {}, prefecture: "東京都" })
    await repo.patchSubscription(owner, endpoint, { preferences: { news: false } })
    const [sub] = await repo.listSubscriptions(service, { preference: "weekly_digest" })
    expect(sub.prefecture).toBe("東京都")
    expect(sub.notificationPreferences).toMatchObject({
      news: false, weekly_digest: true, report_filter: { routeIds: ["a"], period: "school", types: ["traffic"] },
    })
    await repo.patchSubscription(owner, endpoint, { preferences: { report_filter: { period: "all" } } })
    expect((await repo.getSubscription(owner, endpoint))?.notificationPreferences.report_filter).toEqual({ period: "all" })
    expect(await repo.patchSubscription(admin, endpoint, { preferences: { weekly_digest: false } })).toBeNull()
  })

  it('週次の集計は対象週の公開・審査済み報告に限定する', async () => {
    const repo = createPushRepo(database.db as unknown as AppDb)
    await insertReport("ok", "published", "approved")
    await insertReport("pending", "pending", "approved")
    await insertReport("unreviewed", "published", null)
    await insertReport("rejected", "rejected", "rejected")
    const counts = await repo.weeklyCounts(service, "2026-09-02", "2026-09-09")
    expect(counts.reports).toEqual([{ prefecture: null, total: 1 }])
    expect((await repo.weeklyCounts(service, "2026-09-04", "2026-09-11")).reports).toEqual([])
    await expect(repo.weeklyCounts(owner, "2026-09-02", "2026-09-09")).rejects.toThrow()
  })

  it.runIf(process.env.RUN_REPORT_LOAD_100K === '1')('paginates nearby routes from 100k stored geometries', async () => {
    const repo = createPushRepo(database.db as unknown as AppDb)
    const insert = database.sqlite.prepare(`INSERT INTO user_routes
      (id,user_id,name,start_address,start_lat,start_lng,end_address,end_lat,end_lng,route_geometry)
      VALUES (?, 'u','route','a',35,139,'b',35,139,?)`)
    const line = (lat: number) => JSON.stringify({ type: 'LineString', coordinates: [[139,lat],[139.01,lat]] })
    database.sqlite.transaction(() => {
      for (let i = 0; i < 100000; i++) insert.run('r'+i, line(i < 300 ? 35 : 39))
    })()
    database.sqlite.exec('ANALYZE')
    const point = { latitude: 35, longitude: 139.005 }
    const first = await repo.listRoutesWithGeometry(service, point)
    expect(first).toHaveLength(250)
    const second = await repo.listRoutesWithGeometry(service, point, first[249].id)
    expect(second).toHaveLength(50)
    expect(new Set([...first, ...second].map(row => row.id)).size).toBe(300)
  }, 60000)

  it('filters notification routes by stored geometry and follows updates and deletes', async () => {
    const repo = createPushRepo(database.db as unknown as AppDb)
    const insert = database.sqlite.prepare(`INSERT INTO user_routes
      (id,user_id,name,start_address,start_lat,start_lng,end_address,end_lat,end_lng,route_geometry)
      VALUES (?, 'u','route','a',35,139,'b',35,139,?)`)
    const line = (x: number) => JSON.stringify({ type: 'LineString', coordinates: [[x,35],[x+0.01,35]] })
    insert.run('a', line(139))
    insert.run('b', line(140))
    insert.run('c', null)
    const point = { latitude: 35.002, longitude: 139.005 }
    const read = async (after = '') => (await repo.listRoutesWithGeometry(service, point, after)).map(r => r.id)
    expect(await read()).toEqual(['a'])
    database.sqlite.prepare("UPDATE user_routes SET route_geometry=? WHERE id='b'").run(line(139))
    expect(await read('a')).toEqual(['b'])
    database.sqlite.exec("DELETE FROM user_routes WHERE id='a'")
    expect(await read()).toEqual(['b'])
    database.sqlite.exec("UPDATE user_routes SET route_geometry=NULL WHERE id='b'")
    expect(await read()).toEqual([])
    await expect(repo.listRoutesWithGeometry(owner, point)).rejects.toThrow()
  })

  let database: TestDatabase
  beforeEach(() => { database = createTestDatabase() })
  afterEach(() => database.sqlite.close())

  async function insertReport(
    id: string,
    status: string,
    aiModerationStatus: string | null,
    pushNotifiedAt: string | null = null,
  ) {
    await database.db.insert(dangerReports).values({
      id,
      userId: 'user-1',
      title: `attacker-controlled-${id}`,
      dangerType: 'other',
      dangerLevel: 5,
      latitude: 35,
      longitude: 139,
      status,
      aiModerationStatus,
      pushNotifiedAt,
      createdAt: '2026-09-03T00:00:00.000Z',
    })
  }

  it('reclaims expired notification work but protects the new claim from late completion', async () => {
    const repo = createPushRepo(database.db as unknown as AppDb)
    const old = `claim:${Date.now() - 31 * 60_000}:old`
    await insertReport('expired', 'approved', 'approved', old)
    await insertReport('active', 'approved', 'approved', `claim:${Date.now()}:new`)
    expect(await repo.listPendingReportIds(service, '2026-09-01')).toEqual([{ id: 'expired' }])
    expect((await repo.claimReport(service, 'expired')).status).toBe('claimed')
    expect(await repo.completeReportClaim(service, 'expired', old)).toBe(false)
    expect((await repo.claimReport(service, 'expired')).status).toBe('already_claimed')
  })

  it('lists only unnotified public reports whose AI moderation is approved', async () => {
    await Promise.all([
      insertReport('approved', 'approved', 'approved'),
      insertReport('published', 'published', 'approved'),
      insertReport('resolved', 'resolved', 'approved'),
      insertReport('pending', 'pending', 'pending'),
      insertReport('rejected', 'rejected', 'approved'),
      insertReport('not-reviewed', 'approved', null),
      insertReport('needs-review', 'approved', 'needs_review'),
      insertReport('already-sent', 'approved', 'approved', '2026-09-03T01:00:00.000Z'),
    ])
    const repo = createPushRepo(database.db as unknown as AppDb)

    const rows = await repo.listPendingReportIds(service, '2026-09-02T00:00:00.000Z')

    expect(rows.map((row) => row.id).sort()).toEqual(['approved', 'published', 'resolved'])
  })

  it('atomically refuses reports that are not public and AI-approved', async () => {
    await insertReport('pending', 'pending', 'pending')
    await insertReport('rejected', 'rejected', 'approved')
    await insertReport('not-reviewed', 'approved', null)
    await insertReport('needs-review', 'approved', 'needs_review')
    const repo = createPushRepo(database.db as unknown as AppDb)

    for (const id of ['pending', 'rejected', 'not-reviewed', 'needs-review']) {
      await expect(repo.claimReport(service, id, 'user-1')).resolves.toEqual({ status: 'not_ready' })
    }
    const rows = database.sqlite.prepare(
      'select id, push_notified_at from danger_reports order by id',
    ).all()
    expect(rows).toEqual([
      { id: 'needs-review', push_notified_at: null },
      { id: 'not-reviewed', push_notified_at: null },
      { id: 'pending', push_notified_at: null },
      { id: 'rejected', push_notified_at: null },
    ])
  })

  it.each(['approved', 'published', 'resolved'])('claims an eligible %s report exactly once', async (status) => {
    await insertReport(status, status, 'approved')
    const repo = createPushRepo(database.db as unknown as AppDb)

    const first = await repo.claimReport(service, status, 'user-1')
    expect(first).toMatchObject({
      status: 'claimed',
      report: { id: status, dangerType: 'other', prefecture: null, latitude: 35, longitude: 139 },
    })
    await expect(repo.claimReport(service, status, 'user-1')).resolves.toEqual({ status: 'already_claimed' })
    const foreign = await repo.claimReport(service, status, 'different-user')
    const missing = await repo.claimReport(service, 'missing', 'different-user')
    expect(foreign).toEqual({ status: 'not_found' })
    expect(missing).toEqual(foreign)
  })

  it('rechecks eligibility at claim time after a listed report is reopened', async () => {
    await insertReport('reopened', 'approved', 'approved')
    const repo = createPushRepo(database.db as unknown as AppDb)
    expect(await repo.listPendingReportIds(service, '2026-09-02T00:00:00.000Z')).toEqual([{ id: 'reopened' }])
    await database.db.update(dangerReports).set({ status: 'pending', aiModerationStatus: 'needs_review' })

    await expect(repo.claimReport(service, 'reopened')).resolves.toEqual({ status: 'not_ready' })
    expect(database.sqlite.prepare(
      'select push_notified_at from danger_reports where id = ?',
    ).get('reopened')).toEqual({ push_notified_at: null })
  })

  it('invalidates an in-flight claim when an image reopens moderation before fanout', async () => {
    await insertReport('raced', 'approved', 'approved')
    const pushRepo = createPushRepo(database.db as unknown as AppDb)
    const reportRepo = createDangerReportsRepo(database.db as unknown as AppDb)
    const claimed = await pushRepo.claimReport(service, 'raced', 'user-1')
    expect(claimed.status).toBe('claimed')
    if (claimed.status !== 'claimed') throw new Error('Expected report claim')

    await reportRepo.setImages(owner, 'raced', {
      imageKey: 'danger-reports/user-1/raced/review.webp',
    })

    await expect(pushRepo.confirmReportClaim(service, 'raced', claimed.claimedAt)).resolves.toBe(false)
    expect(database.sqlite.prepare(
      'select status, ai_moderation_status, push_notified_at from danger_reports where id = ?',
    ).get('raced')).toEqual({
      status: 'pending', ai_moderation_status: 'needs_review', push_notified_at: null,
    })
  })

  describe('道すじで判定できない人の学区の知らせ(UIUX改装 項目59)', () => {
    it('学区にお子さまを登録している「粗く保存」の人と、道すじを保存していない人を返す(道すじのある人は通学路で知らせる)', async () => {
      database.sqlite.prepare("insert into profiles (id, email, location_precision) values ('coarse-1', 'a@example.com', 'coarse'), ('standard-1', 'b@example.com', 'standard'), ('coarse-2', 'c@example.com', 'coarse'), ('short-1', 'd@example.com', 'standard')").run()
      database.sqlite.prepare("insert into children (id, user_id, nickname, school_district_id) values ('c1', 'coarse-1', 'さく', 'd1'), ('c2', 'coarse-1', 'だい', 'd1'), ('c3', 'standard-1', 'あお', 'd1'), ('c4', 'coarse-2', 'みな', 'd2'), ('c5', 'short-1', 'りん', 'd1')").run()
      const insertRoute = database.sqlite.prepare("insert into user_routes (id, user_id, name, start_lat, start_lng, end_lat, end_lng, start_address, end_address, route_geometry) values (?, ?, '通学路', 35.69, 139.69, 35.69, 139.7, '東京都新宿区', '東京都新宿区', ?)")
      // ふつうの保存で道すじがある人 / 短くて道すじを保存できなかった人
      insertRoute.run('r-standard', 'standard-1', JSON.stringify({ type: 'LineString', coordinates: [[139.692, 35.69], [139.698, 35.69]], trimmedEndsMeters: 200 }))
      insertRoute.run('r-short', 'short-1', null)
      const push = createPushRepo(database.db as unknown as AppDb)

      const rows = await push.listDistrictNotificationUsers(service, ['d1'])

      expect(rows.map((row) => row.userId).sort()).toEqual(['coarse-1', 'short-1'])
      expect(await push.listDistrictNotificationUsers(service, [])).toEqual([])
    })

    it('報告の地点を囲む矩形に入る学区の境界を返す(都道府県が分かればその県だけ)', async () => {
      database.sqlite.prepare("insert into school_districts (id, municipality_code, school_code, prefecture, city, name, source_url, data_year) values ('d1', '13104', 'A1', '東京都', '新宿区', '第一小学校区', 'https://nlftp.mlit.go.jp/', 2023), ('d2', '14100', 'B1', '神奈川県', '横浜市', '横浜小学校区', 'https://nlftp.mlit.go.jp/', 2023)").run()
      const polygon = JSON.stringify({ type: 'Polygon', coordinates: [[[139, 35], [139.02, 35], [139.02, 35.02], [139, 35.02], [139, 35]]] })
      database.sqlite.prepare('insert into school_district_boundaries (id, district_id, min_lng, min_lat, max_lng, max_lat, geometry) values (?, ?, 139, 35, 139.02, 35.02, ?), (?, ?, 139, 35, 139.02, 35.02, ?)')
        .run('b1', 'd1', polygon, 'b2', 'd2', polygon)
      const push = createPushRepo(database.db as unknown as AppDb)

      const rows = await push.listDistrictBoundariesAround(service, { longitude: 139.01, latitude: 35.01, prefecture: '東京都' })

      expect(rows.map((row) => row.districtId)).toEqual(['d1'])
      expect(await push.listDistrictBoundariesAround(service, { longitude: 140, latitude: 36, prefecture: null })).toEqual([])
    })
  })

  describe('運営(人)の承認と、取りこぼしを拾う範囲(UIUX改装 項目59)', () => {
    async function insertWith(id: string, fields: Partial<typeof dangerReports.$inferInsert>) {
      await database.db.insert(dangerReports).values({
        id, userId: 'user-1', title: id, dangerType: 'other', dangerLevel: 3, latitude: 35, longitude: 139,
        status: 'pending', aiModerationStatus: 'needs_review', createdAt: '2026-09-03T00:00:00.000Z', ...fields,
      })
    }
    function row(id: string) {
      return database.sqlite.prepare('select status, ai_moderation_status, human_approved_at, push_notified_at from danger_reports where id = ?').get(id) as {
        status: string; ai_moderation_status: string | null; human_approved_at: string | null; push_notified_at: string | null
      }
    }

    it('管理者が公開にした報告は、AI が承認していなくても通知の対象になる', async () => {
      await insertWith('human', { status: 'pending', aiModerationStatus: 'needs_review' })
      const reports = createDangerReportsRepo(database.db as unknown as AppDb)
      const push = createPushRepo(database.db as unknown as AppDb)
      expect(await push.listPendingReportIds(service, '2026-09-02T00:00:00.000Z')).toEqual([])

      await reports.updateStatus(admin, 'human', 'approved')

      expect(row('human').human_approved_at).not.toBeNull()
      expect((await push.listPendingReportIds(service, '2000-01-01T00:00:00.000Z')).map((item) => item.id)).toEqual(['human'])
      expect((await push.claimReport(service, 'human')).status).toBe('claimed')
    })

    it('審査前のもの(AI も人も承認していない)は、公開の状態でも送らない', async () => {
      await insertWith('unreviewed', { status: 'approved', aiModerationStatus: 'needs_review', humanApprovedAt: null })
      const push = createPushRepo(database.db as unknown as AppDb)

      expect(await push.listPendingReportIds(service, '2000-01-01T00:00:00.000Z')).toEqual([])
      expect((await push.claimReport(service, 'unreviewed')).status).toBe('not_ready')
    })

    it('作成からではなく承認からの時間で拾う(古い承認はまとめて送らない)', async () => {
      await insertWith('old-created-new-approval', {
        status: 'approved', aiModerationStatus: 'approved', createdAt: '2026-08-01T00:00:00.000Z', aiModerationCheckedAt: '2026-09-03T00:00:00.000Z',
      })
      await insertWith('old-approval', {
        status: 'approved', aiModerationStatus: 'needs_review', createdAt: '2026-09-03T00:00:00.000Z', humanApprovedAt: '2026-09-01T00:00:00.000Z',
      })
      const push = createPushRepo(database.db as unknown as AppDb)

      const rows = await push.listPendingReportIds(service, '2026-09-02T00:00:00.000Z')

      expect(rows.map((item) => item.id)).toEqual(['old-created-new-approval'])
    })

    it('非公開に戻したら人の承認を取り消す。サービス(自動処理)による公開は人の承認にしない', async () => {
      await insertWith('toggle', { status: 'pending' })
      const reports = createDangerReportsRepo(database.db as unknown as AppDb)

      await reports.updateStatus(admin, 'toggle', 'approved')
      const approvedAt = row('toggle').human_approved_at
      await reports.updateStatus(admin, 'toggle', 'published')
      expect(row('toggle').human_approved_at).toBe(approvedAt)
      await reports.updateStatus(admin, 'toggle', 'rejected')
      expect(row('toggle').human_approved_at).toBeNull()

      await reports.updateStatus(service, 'toggle', 'approved')
      expect(row('toggle').human_approved_at).toBeNull()
    })

    it('公開中の状態どうしの変更(公開→解決済み)では承認の時刻を付けない(通知していない古い報告を送らない)', async () => {
      await insertWith('legacy', {
        status: 'published', aiModerationStatus: 'approved', createdAt: '2026-01-10T00:00:00.000Z',
        aiModerationCheckedAt: '2026-01-10T00:05:00.000Z', humanApprovedAt: null, pushNotifiedAt: null,
      })
      const reports = createDangerReportsRepo(database.db as unknown as AppDb)
      const push = createPushRepo(database.db as unknown as AppDb)

      await reports.updateStatus(admin, 'legacy', 'resolved')

      expect(row('legacy')).toMatchObject({ status: 'resolved', human_approved_at: null })
      expect(await push.listPendingReportIds(service, new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())).toEqual([])
    })

    it('承認の時刻を記録する前に人が公開した報告も、写真が変わったら審査をやり直す', async () => {
      await insertWith('legacy-human', { status: 'published', aiModerationStatus: 'needs_review', humanApprovedAt: null, pushNotifiedAt: '2026-09-03T01:05:00.000Z' })
      const reports = createDangerReportsRepo(database.db as unknown as AppDb)

      await reports.setImages(owner, 'legacy-human', { imageKey: 'danger-reports/user-1/legacy-human/m-new.webp', imageMasked: true })

      expect(row('legacy-human')).toEqual({ status: 'pending', ai_moderation_status: 'needs_review', human_approved_at: null, push_notified_at: null })
    })

    it('運営(管理者)が写真を足す・消すときは審査に戻さない(公開・承認・通知済みの印はそのまま)', async () => {
      await insertWith('admin-edit', { status: 'published', aiModerationStatus: 'needs_review', humanApprovedAt: '2026-09-03T01:00:00.000Z', pushNotifiedAt: '2026-09-03T01:05:00.000Z' })
      const reports = createDangerReportsRepo(database.db as unknown as AppDb)

      await reports.setImages(admin, 'admin-edit', { processedImageKeys: [] })

      expect(row('admin-edit')).toEqual({ status: 'published', ai_moderation_status: 'needs_review', human_approved_at: '2026-09-03T01:00:00.000Z', push_notified_at: '2026-09-03T01:05:00.000Z' })
    })

    it('人が承認した報告も、写真が変わったら審査をやり直す(人の承認と通知済みの印を外す)', async () => {
      await insertWith('human-image', { status: 'approved', aiModerationStatus: 'needs_review', humanApprovedAt: '2026-09-03T01:00:00.000Z', pushNotifiedAt: '2026-09-03T01:05:00.000Z' })
      const reports = createDangerReportsRepo(database.db as unknown as AppDb)

      await reports.setImages(owner, 'human-image', { imageKey: 'danger-reports/user-1/human-image/new.webp' })

      expect(row('human-image')).toEqual({ status: 'pending', ai_moderation_status: 'needs_review', human_approved_at: null, push_notified_at: null })
    })
  })

  describe('配信した時刻(UIUX改装 項目60)', () => {
    it('配信できた購読にだけ時刻を残す(保持期間の掃除で、配信が続いている購読を消さないため)', async () => {
      const insert = database.sqlite.prepare("insert into push_subscriptions (id, user_id, endpoint, p256dh, auth) values (?, 'u', ?, 'k', 'a')")
      insert.run('s1', 'https://push/1')
      insert.run('s2', 'https://push/2')
      const push = createPushRepo(database.db as unknown as AppDb)

      await push.markSubscriptionsNotified(service, ['s1', 's1'], '2026-10-29T00:00:00.000Z')

      expect(database.sqlite.prepare('select id, last_notified_at from push_subscriptions order by id').all()).toEqual([
        { id: 's1', last_notified_at: '2026-10-29T00:00:00.000Z' },
        { id: 's2', last_notified_at: null },
      ])
      await expect(push.markSubscriptionsNotified(owner, ['s1'], '2026-10-29T00:00:00.000Z')).rejects.toThrow('Service actor is required')
    })
  })

  describe('集めた事案と、保存済みの事案の見比べ', () => {
    const insertAlert = (id: string, prefecture: string, city: string | null, occurredAt: string, rest: { sourceUrl?: string; pushedAt?: string } = {}) =>
      database.sqlite.prepare("insert into local_safety_alerts (id, prefecture, city, category, description, source_url, occurred_at, push_notified_at, created_at) values (?, ?, ?, 'voice_call', '声かけの事案です', ?, ?, ?, '2026-12-23T00:00:00.000Z')")
        .run(id, prefecture, city, rest.sourceUrl ?? null, occurredAt, rest.pushedAt ?? null)
    const read = (id: string) => database.sqlite.prepare('select city, description, source_url, push_notified_at from local_safety_alerts where id = ?').get(id)

    it('指定した都道府県の、指定した時刻の範囲に起きた事案だけを返す', async () => {
      insertAlert('in', '愛知県', '名古屋市', '2026-12-21T03:15:00.000Z', { sourceUrl: 'https://example.com/a' })
      insertAlert('edge', '岐阜県', null, '2026-12-22T00:00:00.000Z')
      insertAlert('old', '愛知県', '半田市', '2026-12-19T23:59:59.999Z')
      insertAlert('later', '愛知県', '半田市', '2026-12-22T00:00:00.001Z')
      insertAlert('other', '東京都', '新宿区', '2026-12-21T03:15:00.000Z')
      const push = createPushRepo(database.db as unknown as AppDb)
      const range = { prefectures: ['愛知県', '岐阜県'], from: '2026-12-20T00:00:00.000Z', to: '2026-12-22T00:00:00.000Z' }

      expect(await push.listAlertsBetween(service, range)).toEqual([
        { id: 'in', prefecture: '愛知県', city: '名古屋市', category: 'voice_call', description: '声かけの事案です', source_url: 'https://example.com/a', occurred_at: '2026-12-21T03:15:00.000Z', created_at: '2026-12-23T00:00:00.000Z' },
        { id: 'edge', prefecture: '岐阜県', city: null, category: 'voice_call', description: '声かけの事案です', source_url: null, occurred_at: '2026-12-22T00:00:00.000Z', created_at: '2026-12-23T00:00:00.000Z' },
      ])
      await expect(push.listAlertsBetween(owner, range)).rejects.toThrow('Service actor is required')
    })

    it('一度に多く届いても、D1 の変数の上限(100個)を超えないように分けて保存する', async () => {
      const most = { value: 0 }
      const counted = createTestDatabase({ logger: { logQuery: (_query, params) => { most.value = Math.max(most.value, params.length) } } })
      const alerts = Array.from({ length: 30 }, (_, index) => ({
        prefecture: '愛知県', city: `第${index}市`, category: 'voice_call', description: '声かけの事案です', source_url: 'https://example.com/a', occurred_at: '2026-12-21T03:15:00.000Z',
      }))

      const inserted = await createPushRepo(counted.db as unknown as AppDb).insertAlerts(service, [...alerts, alerts[0]])

      expect(new Set(inserted.map((row) => row.id)).size).toBe(30)
      expect(counted.sqlite.prepare('select count(*) as count from local_safety_alerts').get()).toEqual({ count: 30 })
      expect(most.value).toBeLessThanOrEqual(D1_MAX_BOUND_PARAMETERS)
      counted.sqlite.close()
    })

    it('市区町村・説明・出典を書き足し、知らせた印は残す(もう一度通知しない)', async () => {
      insertAlert('a1', '愛知県', '名古屋市', '2026-12-21T03:15:00.000Z', { pushedAt: '2026-12-21T04:00:00.000Z' })
      const push = createPushRepo(database.db as unknown as AppDb)

      expect(await push.completeAlert(service, 'a1', { city: '名古屋市千種区', description: 'くわしい説明です', source_url: 'https://example.com/a' })).toBe(true)

      expect(read('a1')).toEqual({ city: '名古屋市千種区', description: 'くわしい説明です', source_url: 'https://example.com/a', push_notified_at: '2026-12-21T04:00:00.000Z' })
      await expect(push.completeAlert(owner, 'a1', { city: '名古屋市西区', description: '別の説明です', source_url: null })).rejects.toThrow('Service actor is required')
    })

    it('同じ場所・同じ時刻の別の行があるときは書き足さず、失敗もしない', async () => {
      insertAlert('a1', '愛知県', '名古屋市', '2026-12-21T03:15:00.000Z')
      insertAlert('a2', '愛知県', '名古屋市千種区', '2026-12-21T03:15:00.000Z')
      insertAlert('a3', '岐阜県', '名古屋市千種区', '2026-12-21T03:15:00.000Z')
      const push = createPushRepo(database.db as unknown as AppDb)

      expect(await push.completeAlert(service, 'a1', { city: '名古屋市千種区', description: '声かけの事案です', source_url: null })).toBe(false)
      expect(read('a1')).toMatchObject({ city: '名古屋市' })
      // 市区町村が分からないままでも、出典は書き足せる
      insertAlert('a4', '愛知県', null, '2026-12-21T03:15:00.000Z')
      expect(await push.completeAlert(service, 'a4', { city: null, description: '声かけの事案です', source_url: 'https://example.com/b' })).toBe(true)
      expect(read('a4')).toMatchObject({ city: null, source_url: 'https://example.com/b' })
    })
  })
})
