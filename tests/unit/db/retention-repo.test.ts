// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DEMO_SAMPLE_MODERATION_REASON } from '@/lib/admin-report-moderation-queue'
import type { Actor } from '@/lib/db/authz'
import type { AppDb } from '@/lib/db/client'
import { D1_MAX_BOUND_PARAMETERS } from '@/lib/db/d1-limits'
import { createDangerReportsRepo } from '@/lib/db/repos/danger-reports.repo'
import { createRetentionRepo } from '@/lib/db/repos/retention.repo'
import { createTestDatabase, type TestDatabase } from '@/lib/db/testing'
import { isExpiredBackupKey, retentionCutoff } from '@/lib/retention/policy'

const service: Actor = { kind: 'service' }
const NOW = new Date('2026-10-29T00:00:00.000Z')
const daysAgo = (days: number) => retentionCutoff(NOW, days)

let database: TestDatabase

function addReport(id: string, status: string, fields: { createdAt?: string; updatedAt?: string; humanApprovedAt?: string | null; reason?: string | null } = {}) {
  database.sqlite.prepare(`insert into danger_reports (id, user_id, title, danger_type, danger_level, latitude, longitude, status, image_key, processed_image_keys,
      reward_points, created_at, updated_at, human_approved_at, ai_moderation_reason)
    values (?, 'owner', '交差点', 'traffic', 3, 35, 139, ?, ?, ?, 20, ?, ?, ?, ?)`)
    .run(id, status, `danger-reports/owner/${id}/m-a.webp`, JSON.stringify([`danger-reports/owner/${id}/m-b.webp`]),
      fields.createdAt ?? daysAgo(1), fields.updatedAt ?? fields.createdAt ?? daysAgo(1), fields.humanApprovedAt ?? null, fields.reason ?? null)
}

beforeEach(() => {
  database = createTestDatabase()
  database.sqlite.prepare("insert into user_points (user_id, points) values ('owner', 100)").run()
})

afterEach(() => {
  database.sqlite.close()
})

describe('保持期間を過ぎたデータ(UIUX改装 項目60)', () => {
  it('非公開は作成から90日、公開中は承認から2年、解決済みは解決から90日で消す(デモの見本は消さない)', async () => {
    addReport('pending-old', 'pending', { createdAt: daysAgo(91) })
    addReport('pending-new', 'pending', { createdAt: daysAgo(89) })
    addReport('rejected-old', 'rejected', { createdAt: daysAgo(100) })
    addReport('published-old', 'published', { createdAt: daysAgo(800), humanApprovedAt: daysAgo(731) })
    addReport('published-reapproved', 'approved', { createdAt: daysAgo(800), humanApprovedAt: daysAgo(100) })
    addReport('resolved-old', 'resolved', { createdAt: daysAgo(400), updatedAt: daysAgo(91) })
    addReport('resolved-new', 'resolved', { createdAt: daysAgo(400), updatedAt: daysAgo(10) })
    addReport('demo-sample', 'pending', { createdAt: daysAgo(300), reason: DEMO_SAMPLE_MODERATION_REASON })
    database.sqlite.prepare("insert into report_images (id, report_id, image_key) values ('extra', 'pending-old', 'danger-reports/owner/pending-old/extra.webp')").run()
    const repo = createRetentionRepo(database.db as unknown as AppDb)

    const expired = await repo.listExpiredReports(service, NOW)

    expect(expired.map((report) => report.id).sort()).toEqual(['pending-old', 'published-old', 'rejected-old', 'resolved-old'])
    expect(expired.find((report) => report.id === 'pending-old')?.mediaKeys.sort()).toEqual([
      'danger-reports/owner/pending-old/extra.webp', 'danger-reports/owner/pending-old/m-a.webp', 'danger-reports/owner/pending-old/m-b.webp',
    ])

    expect(await repo.deleteReports(service, expired.map((report) => report.id))).toBe(4)
    // 期限切れで消しても、投稿者が得たポイントは減らさない
    expect(database.sqlite.prepare("select points from user_points where user_id = 'owner'").get()).toEqual({ points: 100 })
    expect(database.sqlite.prepare('select count(*) as n from danger_reports').get()).toEqual({ n: 4 })
  })

  describe('いちど公開したあとで、非公開に戻った報告', () => {
    const admin: Actor = { kind: 'user', id: 'admin', email: null, isAdmin: true }
    const owner: Actor = { kind: 'user', id: 'owner', email: null, isAdmin: false }
    const reports = () => createDangerReportsRepo(database.db as unknown as AppDb)
    const addPhoto = (id: string) => reports().setImages(owner, id, { processedImageKeys: [`danger-reports/owner/${id}/m-new.webp`] })
    /** NOW から days 日後の掃除で消える報告 */
    const expiredIn = async (days: number) => (await createRetentionRepo(database.db as unknown as AppDb)
      .listExpiredReports(service, new Date(daysAgo(-days)))).map((report) => report.id).sort()

    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: NOW }) })
    afterEach(() => { vi.useRealTimers() })

    it.each([
      ['approved', 'pending'], ['published', 'pending'], ['resolved', 'pending'],
      ['approved', 'rejected'], ['published', 'rejected'], ['resolved', 'rejected'],
    ])('運営が隠した(%s → %s)古い報告は、翌朝には消さず、隠した日から90日で消す', async (from, to) => {
      addReport('old', from, { createdAt: daysAgo(400), humanApprovedAt: daysAgo(390) })
      await reports().updateStatus(admin, 'old', to)

      expect(await expiredIn(1)).toEqual([])
      expect(await expiredIn(89)).toEqual([])
      expect(await expiredIn(91)).toEqual(['old'])
    })

    it.each(['approved', 'published', 'resolved'])('投稿した人が写真を足して審査に戻った(%s から)古い報告も、戻った日から90日で消す', async (from) => {
      addReport('old', from, { createdAt: daysAgo(400) })
      expect((await addPhoto('old')).status).toBe('pending')

      expect(await expiredIn(1)).toEqual([])
      expect(await expiredIn(89)).toEqual([])
      expect(await expiredIn(91)).toEqual(['old'])
    })

    it('いちども公開していない報告は、却下しても写真を足しても、作成から90日のまま', async () => {
      addReport('rejected', 'pending', { createdAt: daysAgo(89) })
      addReport('photo', 'pending', { createdAt: daysAgo(89) })
      await reports().updateStatus(admin, 'rejected', 'rejected')
      await addPhoto('photo')

      expect(await expiredIn(0)).toEqual([])
      expect(await expiredIn(2)).toEqual(['photo', 'rejected'])
    })

    it('隠したあとで却下に変えたり写真を足したりしても、数え直さない', async () => {
      addReport('old', 'published', { createdAt: daysAgo(400) })
      database.sqlite.prepare("update danger_reports set ai_moderation_status = 'approved' where id = 'old'").run()
      vi.setSystemTime(new Date(daysAgo(60)))
      await reports().updateStatus(admin, 'old', 'pending')
      vi.setSystemTime(NOW)
      await reports().updateStatus(admin, 'old', 'rejected')
      // AI が前に承認した報告なので、写真を足すと審査中に戻る。それでも、公開をやめた日は変わらない
      expect((await addPhoto('old')).status).toBe('pending')

      expect(await expiredIn(29)).toEqual([])
      expect(await expiredIn(31)).toEqual(['old'])
    })

    it('公開し直してからまた隠したら、あとで隠した日から数える', async () => {
      addReport('old', 'published', { createdAt: daysAgo(400) })
      vi.setSystemTime(new Date(daysAgo(60)))
      await reports().updateStatus(admin, 'old', 'rejected')
      vi.setSystemTime(new Date(daysAgo(30)))
      await reports().updateStatus(admin, 'old', 'published')
      vi.setSystemTime(NOW)
      await reports().updateStatus(admin, 'old', 'pending')

      expect(await expiredIn(89)).toEqual([])
      expect(await expiredIn(91)).toEqual(['old'])
    })
  })

  it('180日、更新も配信もない通知の購読を消す(配信が続いている購読は残す)', async () => {
    const insert = database.sqlite.prepare("insert into push_subscriptions (id, user_id, endpoint, p256dh, auth, updated_at, last_notified_at) values (?, 'u', ?, 'k', 'a', ?, ?)")
    insert.run('stale', 'https://push/1', daysAgo(200), null)
    insert.run('notified', 'https://push/2', daysAgo(200), daysAgo(3))
    insert.run('fresh', 'https://push/3', daysAgo(10), null)

    expect(await createRetentionRepo(database.db as unknown as AppDb).deleteStaleSubscriptions(service, NOW)).toBe(1)
    expect(database.sqlite.prepare('select id from push_subscriptions order by id').all()).toEqual([{ id: 'fresh' }, { id: 'notified' }])
  })

  it('30日より前の報告の作成の記録を消す', async () => {
    const seconds = (iso: string) => Math.floor(new Date(iso).getTime() / 1000)
    const insert = database.sqlite.prepare("insert into report_create_history (report_id, user_id, created_at) values (?, 'u', ?)")
    insert.run('old', seconds(daysAgo(31)))
    insert.run('new', seconds(daysAgo(29)))

    expect(await createRetentionRepo(database.db as unknown as AppDb).deleteOldReportCreateHistory(service, NOW)).toBe(1)
    expect(database.sqlite.prepare('select report_id from report_create_history').all()).toEqual([{ report_id: 'new' }])
  })

  it('期限切れが多くても、1回の問い合わせの変数は D1 の上限(100個)を超えない', async () => {
    const maxParams = { value: 0 }
    const counted = createTestDatabase({ logger: { logQuery: (_query, params) => { maxParams.value = Math.max(maxParams.value, params.length) } } })
    try {
      // 1時間に10件までの投稿の制限は、この確かめには関係ないので外す
      counted.sqlite.exec('drop trigger report_create_quota')
      const insertReport = counted.sqlite.prepare(`insert into danger_reports (id, user_id, title, danger_type, danger_level, latitude, longitude, status, created_at, updated_at)
        values (?, 'owner', '交差点', 'traffic', 3, 35, 139, 'pending', ?, ?)`)
      const insertImage = counted.sqlite.prepare('insert into report_images (id, report_id, image_key) values (?, ?, ?)')
      for (let index = 0; index < 150; index += 1) {
        insertReport.run(`old-${index}`, daysAgo(120), daysAgo(120))
        insertImage.run(`image-${index}`, `old-${index}`, `danger-reports/owner/old-${index}/m-extra.webp`)
      }
      const repo = createRetentionRepo(counted.db as unknown as AppDb)

      const expired = await repo.listExpiredReports(service, NOW)
      expect(expired).toHaveLength(150)
      expect(expired.every((report) => report.mediaKeys.length === 1)).toBe(true)
      expect(await repo.deleteReports(service, expired.map((report) => report.id))).toBe(150)
      expect(maxParams.value).toBeGreaterThan(0)
      expect(maxParams.value).toBeLessThanOrEqual(D1_MAX_BOUND_PARAMETERS)
    } finally {
      counted.sqlite.close()
    }
  })

  it('利用者からは呼べない', async () => {
    await expect(createRetentionRepo(database.db as unknown as AppDb).listExpiredReports({ kind: 'user', id: 'u', email: null, isAdmin: true }, NOW))
      .rejects.toThrow('Service actor is required')
  })

  it('バックアップは30日より前の日付のものを消す', () => {
    expect(isExpiredBackupKey('d1/2026-09-28.sql.gz', NOW)).toBe(true)
    expect(isExpiredBackupKey('d1/2026-09-30.sql.gz', NOW)).toBe(false)
    expect(isExpiredBackupKey('other/2020-01-01.sql.gz', NOW)).toBe(false)
  })
})
