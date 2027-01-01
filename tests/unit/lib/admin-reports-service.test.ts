// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Actor } from '@/lib/db/authz'
import { createTestDatabase, type TestDatabase } from '@/lib/db/testing'
import { LEADERBOARD_EXCLUDED_EMAILS_ENV } from '@/lib/leaderboard-exclusions'

const state = vi.hoisted(() => ({
  db: null as unknown,
  actor: { kind: 'user', id: 'admin', email: 'owner@corp.jp', isAdmin: true } as Actor,
  afterRead: null as null | (() => void),
}))

vi.mock('@/lib/db/client', () => ({ getDb: () => state.db }))
vi.mock('@/lib/auth/actor', () => ({ getActor: async () => state.actor }))
// 「読んだあと、書く前」に割り込めるようにする(ほかは本物)
vi.mock('@/lib/db/repos/danger-reports.repo', async (original) => {
  const actual = await original<typeof import('@/lib/db/repos/danger-reports.repo')>()
  return {
    ...actual,
    getDangerReportById: async (...args: Parameters<typeof actual.getDangerReportById>) => {
      const report = await actual.getDangerReportById(...args)
      const interrupt = state.afterRead
      state.afterRead = null
      interrupt?.()
      return report
    },
  }
})

import { getReportsWithProfiles, UnseenReportPhotosError, updateReportStatus } from '@/lib/admin-reports-service'

describe('admin reports service marks demo/test owners without exposing emails', () => {
  let database: TestDatabase

  beforeEach(() => {
    delete process.env[LEADERBOARD_EXCLUDED_EMAILS_ENV]
    database = createTestDatabase()
    state.db = database.db
    const profile = database.sqlite.prepare('insert into profiles (id, email, display_name) values (?, ?, ?)')
    profile.run('demo', 'demo@example.com', 'デモ')
    profile.run('tester', 'user@test.com', 'テスト')
    profile.run('staff', 'staff@corp.jp', '職員')
    profile.run('real', 'real@gmail.com', '保護者')
    const report = database.sqlite.prepare(
      "insert into danger_reports (id, user_id, title, danger_type, danger_level, latitude, longitude) values (?, ?, ?, 'traffic', 3, 35.68, 139.76)",
    )
    for (const [id, userId] of [['r-demo', 'demo'], ['r-tester', 'tester'], ['r-staff', 'staff'], ['r-real', 'real'], ['r-orphan', 'no-profile']]) {
      report.run(id, userId, `報告 ${id}`)
    }
  })
  afterEach(() => {
    delete process.env[LEADERBOARD_EXCLUDED_EMAILS_ENV]
    database.sqlite.close()
  })

  it('sets owner_excluded from the same rules as the leaderboard', async () => {
    process.env[LEADERBOARD_EXCLUDED_EMAILS_ENV] = 'staff@corp.jp'
    const reports = await getReportsWithProfiles()
    const flags = Object.fromEntries(reports.map((report) => [report.id, report.owner_excluded]))

    expect(flags).toEqual({ 'r-demo': true, 'r-tester': true, 'r-staff': true, 'r-real': false, 'r-orphan': false })
    expect(reports.find((report) => report.id === 'r-real')?.profiles).toEqual({ display_name: '保護者' })
  })

  it('sends every processed picture, so that the reviewer can see all of them before publishing', async () => {
    const keys = ['m-a', 'm-b', 'before-masking'].map((name) => `danger-reports/real/r-real/${name}.webp`)
    database.sqlite.prepare("update danger_reports set processed_image_keys = ? where id = 'r-real'").run(JSON.stringify(keys))
    const report = (await getReportsWithProfiles()).find(({ id }) => id === 'r-real')

    expect(report?.processed_image_urls).toEqual(keys.map((key) => `/api/media/private/${key}`))
  })

  it('never puts an email address into the response', async () => {
    process.env[LEADERBOARD_EXCLUDED_EMAILS_ENV] = 'staff@corp.jp'
    const body = JSON.stringify(await getReportsWithProfiles())

    expect(body).not.toMatch(/@(example\.com|test\.com|corp\.jp|gmail\.com)/)
    expect(body).not.toContain('"email"')
  })
})

describe('a report is published only with the photos that the reviewer saw', () => {
  let database: TestDatabase
  const key = (name: string) => `danger-reports/real/r-1/${name}.webp`
  const url = (name: string) => `/api/media/private/${key(name)}`
  const setPhotos = (original: string | null, processed: string[]) => database.sqlite
    .prepare("update danger_reports set image_key = ?, processed_image_keys = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') || ? where id = 'r-1'")
    .run(original && key(original), JSON.stringify(processed.map(key)), `#${processed.join()}`)
  const status = () => (database.sqlite.prepare("select status from danger_reports where id = 'r-1'").get() as { status: string }).status

  beforeEach(() => {
    state.afterRead = null
    database = createTestDatabase()
    state.db = database.db
    database.sqlite.prepare(
      "insert into danger_reports (id, user_id, title, danger_type, danger_level, latitude, longitude) values ('r-1', 'real', '報告', 'traffic', 3, 35.68, 139.76)",
    ).run()
    setPhotos('m-original', ['m-a', 'm-b'])
  })
  afterEach(() => database.sqlite.close())

  it.each(['approved', 'published', 'resolved'] as const)('allows %s when every photo was seen', async (next) => {
    await updateReportStatus('r-1', next, [url('m-original'), url('m-a'), url('m-b')])
    expect(status()).toBe(next)
  })

  it.each(['approved', 'published', 'resolved'] as const)('stops %s when a photo was added later, and returns the current report', async (next) => {
    setPhotos('m-original', ['m-a', 'm-b', 'm-added'])
    const stopped = await updateReportStatus('r-1', next, [url('m-original'), url('m-a'), url('m-b')]).catch((error: unknown) => error)
    expect(stopped).toBeInstanceOf(UnseenReportPhotosError)
    expect((stopped as UnseenReportPhotosError).report).toMatchObject({ id: 'r-1', status: 'pending', processed_image_urls: [url('m-a'), url('m-b'), url('m-added')] })
    expect(status()).toBe('pending')
  })

  it('stops when the original was replaced, or when the screen did not say what was seen', async () => {
    setPhotos('m-replaced', ['m-a', 'm-b'])
    await expect(updateReportStatus('r-1', 'approved', [url('m-original'), url('m-a'), url('m-b')])).rejects.toBeInstanceOf(UnseenReportPhotosError)
    await expect(updateReportStatus('r-1', 'approved')).rejects.toBeInstanceOf(UnseenReportPhotosError)
    expect(status()).toBe('pending')
  })

  it('also checks the picture that the older version kept in its own column', async () => {
    database.sqlite.prepare("update danger_reports set processed_image_key = ? where id = 'r-1'").run(key('m-older'))
    await expect(updateReportStatus('r-1', 'approved', [url('m-original'), url('m-a'), url('m-b')])).rejects.toBeInstanceOf(UnseenReportPhotosError)
    await updateReportStatus('r-1', 'approved', [url('m-original'), url('m-older'), url('m-a'), url('m-b')])
    expect(status()).toBe('approved')
  })

  it('does not stop when a photo was only removed, or when the report has no photos', async () => {
    setPhotos('m-original', ['m-a'])
    await updateReportStatus('r-1', 'approved', [url('m-original'), url('m-a'), url('m-b')])
    expect(status()).toBe('approved')
    setPhotos(null, [])
    await updateReportStatus('r-1', 'published')
    expect(status()).toBe('published')
  })

  it('always lets the reviewer hide a report, whatever was seen', async () => {
    await updateReportStatus('r-1', 'rejected')
    expect(status()).toBe('rejected')
    await updateReportStatus('r-1', 'pending')
    expect(status()).toBe('pending')
  })

  it('returns the report as it is after the change, so that the screen can show it', async () => {
    await expect(updateReportStatus('r-1', 'approved', [url('m-original'), url('m-a'), url('m-b')]))
      .resolves.toMatchObject({ id: 'r-1', status: 'approved', processed_image_urls: [url('m-a'), url('m-b')] })
    // AI がまだ見ていない報告を審査中に戻すと、人の確認に回る
    await expect(updateReportStatus('r-1', 'pending'))
      .resolves.toMatchObject({ id: 'r-1', status: 'pending', ai_moderation_status: 'needs_review' })
  })

  it('notices a photo that is added between the check and the update', async () => {
    state.afterRead = () => setPhotos('m-original', ['m-a', 'm-b', 'm-just-now'])
    await expect(updateReportStatus('r-1', 'approved', [url('m-original'), url('m-a'), url('m-b')])).rejects.toBeInstanceOf(UnseenReportPhotosError)
    expect(status()).toBe('pending')
  })

  it('goes on when something else about the report changed in between', async () => {
    state.afterRead = () => database.sqlite.prepare("update danger_reports set updated_at = 'another time' where id = 'r-1'").run()
    await updateReportStatus('r-1', 'approved', [url('m-original'), url('m-a'), url('m-b')])
    expect(status()).toBe('approved')
  })
})
