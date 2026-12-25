import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Actor } from '@/lib/db/authz'
import type { AppDb } from '@/lib/db/client'
import { createSocialRepo } from '@/lib/db/repos/social.repo'
import { createTestDatabase, type TestDatabase } from '@/lib/db/testing'

const actor: Actor = { kind: 'user', id: 'user-1', email: null, isAdmin: false }

describe('social D1 repository', () => {
  let database: TestDatabase

  beforeEach(() => {
    database = createTestDatabase()
    database.sqlite.prepare(`
      insert into danger_reports (
        id, user_id, title, danger_type, danger_level, latitude, longitude, status
      ) values ('report-1', 'author-1', 'Report', 'traffic', 3, 35, 139, 'published')
    `).run()
  })

  afterEach(() => database.sqlite.close())

  it('toggles likes with a unique row and returns aggregate count', async () => {
    const repo = createSocialRepo(database.db as unknown as AppDb)

    await expect(repo.toggleLike(actor, 'report-1')).resolves.toEqual({ active: true, count: 1 })
    await expect(repo.toggleLike(actor, 'report-1')).resolves.toEqual({ active: false, count: 0 })
  })

  it('keeps bookmark state independent from likes', async () => {
    const repo = createSocialRepo(database.db as unknown as AppDb)

    await repo.toggleLike(actor, 'report-1')
    await expect(repo.toggleBookmark(actor, 'report-1')).resolves.toEqual({ active: true, count: 1 })

    const likeCount = database.sqlite.prepare(
      "select count(*) as count from report_likes where report_id = 'report-1'",
    ).get() as { count: number }
    expect(likeCount.count).toBe(1)
  })

  it('rejects anonymous mutation before touching D1', async () => {
    const repo = createSocialRepo(database.db as unknown as AppDb)

    await expect(repo.toggleLike({ kind: 'anon' }, 'report-1')).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })

  it('returns aggregate counts plus only the current user state', async () => {
    const repo = createSocialRepo(database.db as unknown as AppDb)
    await repo.toggleLike(actor, 'report-1')
    database.sqlite.prepare(`
      insert into report_likes (id, user_id, report_id)
      values ('like-other', 'other-user', 'report-1')
    `).run()

    await expect(repo.listInteractions(actor, ['report-1'])).resolves.toEqual([{
      reportId: 'report-1',
      liked: true,
      likeCount: 2,
      saved: false,
      saveCount: 0,
    }])
  })

  describe('不適切な投稿の通報', () => {
    const other: Actor = { ...actor, id: 'user-2' }
    const flags = () => database.sqlite.prepare('select reporter_user_id, target_report_id, reason from report_flags order by rowid').all()
    const shiftFlags = (hours: number) => database.sqlite.prepare('update report_flags set created_at = ?').run(new Date(Date.now() - hours * 60 * 60 * 1000).toISOString())

    it('同じ人が同じ投稿を続けて通報しても、残すのは最初の1件だけ', async () => {
      const repo = createSocialRepo(database.db as unknown as AppDb)

      await expect(repo.flagReport(actor, 'report-1', '  広告です  ')).resolves.toEqual({ created: true })
      await expect(repo.flagReport(actor, 'report-1')).resolves.toEqual({ created: false })
      shiftFlags(23)
      await expect(repo.flagReport(actor, 'report-1', '別の理由')).resolves.toEqual({ created: false })
      expect(flags()).toEqual([{ reporter_user_id: 'user-1', target_report_id: 'report-1', reason: '広告です' }])
    })

    it('24時間たったら、新しい通報として残す(あとから書かれたコメントなどの通報を捨てない)', async () => {
      const repo = createSocialRepo(database.db as unknown as AppDb)

      await repo.flagReport(actor, 'report-1')
      shiftFlags(25)
      await expect(repo.flagReport(actor, 'report-1', '子どもの名前が書かれています')).resolves.toEqual({ created: true })
      expect(flags()).toHaveLength(2)
    })

    it('同時に届いても、残すのは1件だけ', async () => {
      const repo = createSocialRepo(database.db as unknown as AppDb)

      const results = await Promise.all(Array.from({ length: 6 }, () => repo.flagReport(actor, 'report-1')))

      expect(results.filter((result) => result?.created)).toHaveLength(1)
      expect(flags()).toHaveLength(1)
    })

    it('別の人の通報も、別の投稿への通報も残す', async () => {
      const repo = createSocialRepo(database.db as unknown as AppDb)
      database.sqlite.prepare("insert into danger_reports (id, user_id, title, danger_type, danger_level, latitude, longitude, status) values ('report-2', 'author-2', 'Report', 'traffic', 3, 35, 139, 'published')").run()

      await expect(repo.flagReport(actor, 'report-1')).resolves.toEqual({ created: true })
      await expect(repo.flagReport(other, 'report-1')).resolves.toEqual({ created: true })
      await expect(repo.flagReport(actor, 'report-2')).resolves.toEqual({ created: true })
      expect(flags()).toHaveLength(3)
    })

    it('ない投稿は null を返し、何も残さない', async () => {
      const repo = createSocialRepo(database.db as unknown as AppDb)

      await expect(repo.flagReport(actor, 'missing')).resolves.toBeNull()
      expect(flags()).toHaveLength(0)
    })
  })
})
