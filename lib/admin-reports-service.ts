import { inArray } from 'drizzle-orm'

import { getActor } from '@/lib/auth/actor'
import { reportPhotoUrls } from '@/lib/admin-report-moderation-queue'
import { toDangerReportJson } from '@/lib/danger-report-api'
import { PUBLIC_DANGER_REPORT_STATUSES } from '@/lib/danger-report-status'
import { assertCan } from '@/lib/db/authz'
import { getDb } from '@/lib/db/client'
import { getDangerReportById, listDangerReports, updateDangerReportStatus } from '@/lib/db/repos/danger-reports.repo'
import { profiles } from '@/lib/db/schema'
import { getLeaderboardExclusions, isLeaderboardExcludedEmail } from '@/lib/leaderboard-exclusions'

const D1_IN_CLAUSE_CHUNK_SIZE = 50

export type ReportWithProfile = ReturnType<typeof toDangerReportJson> & {
  profiles: { display_name: string | null } | null
  /** 投稿者がデモ・テストアカウントか(審査キューでデモ用サンプルを隠すため)。メール自体は返さない */
  owner_excluded: boolean
}

async function requireAdminActor() {
  const actor = await getActor()
  if (actor.kind !== 'user' || !actor.isAdmin) throw new Error('管理者権限が必要です')
  return actor
}

export async function getReportsWithProfiles(): Promise<ReportWithProfile[]> {
  const actor = await requireAdminActor()
  const reports = await listDangerReports(actor, { limit: 2_000 })
  if (!reports.length) return []
  // メールはデモ・テストアカウントの判定にだけ使い、レスポンスには含めない(管理者だけが通る経路)。
  assertCan(actor, 'select', 'profiles')
  const userIds = [...new Set(reports.map((report) => report.userId))]
  const db = getDb()
  const profileRows = []
  for (let offset = 0; offset < userIds.length; offset += D1_IN_CLAUSE_CHUNK_SIZE) {
    const chunk = userIds.slice(offset, offset + D1_IN_CLAUSE_CHUNK_SIZE)
    profileRows.push(...await db.select({ id: profiles.id, displayName: profiles.displayName, email: profiles.email })
      .from(profiles).where(inArray(profiles.id, chunk)))
  }
  const byId = new Map(profileRows.map((profile) => [profile.id, profile.displayName]))
  const exclusions = getLeaderboardExclusions()
  const excludedOwnerIds = new Set(profileRows
    .filter((profile) => isLeaderboardExcludedEmail(profile.email, exclusions))
    .map((profile) => profile.id))
  return reports.map((report) => ({
    ...toDangerReportJson(report),
    profiles: byId.has(report.userId) ? { display_name: byId.get(report.userId) ?? null } : null,
    owner_excluded: excludedOwnerIds.has(report.userId),
  }))
}

/** 審査した人が見ていない写真があるので、公開しなかった。report はいまの報告 */
export class UnseenReportPhotosError extends Error {
  constructor(readonly report: ReturnType<typeof toDangerReportJson>) {
    super('The report has photos that the reviewer has not seen')
  }
}

/**
 * 審査の結果を記録し、記録したあとの報告を返す。ほかの人にも見える状態にするときは、いまの写真が全部
 * seenPhotos(審査した人の画面に出ていた写真)にあることを確かめる。隠すほう(審査中・却下)は、いつでもできる。
 */
export async function updateReportStatus(
  reportId: string,
  status: 'pending' | 'approved' | 'published' | 'resolved' | 'rejected',
  seenPhotos: readonly string[] = [],
): Promise<ReturnType<typeof toDangerReportJson>> {
  const actor = await requireAdminActor()
  if (!(PUBLIC_DANGER_REPORT_STATUSES as readonly string[]).includes(status)) {
    const updated = await updateDangerReportStatus(actor, reportId, status)
    if (!updated) throw new Error('Danger report not found')
    return toDangerReportJson(updated)
  }
  // 確かめてから書くまでのあいだに報告が変わったら、読み直して確かめ直す
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await getDangerReportById(actor, reportId)
    if (!current) throw new Error('Danger report not found')
    const report = toDangerReportJson(current)
    if (reportPhotoUrls(report).some((url) => !seenPhotos.includes(url))) throw new UnseenReportPhotosError(report)
    const updated = await updateDangerReportStatus(actor, reportId, status, current.updatedAt)
    if (updated) return toDangerReportJson(updated)
  }
  throw new Error('報告が続けて変わったため、更新できませんでした。もう一度お試しください。')
}
