// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import type { Actor } from "@/lib/db/authz"
import type { AppDb } from "@/lib/db/client"
import { createDangerReportsRepo } from "@/lib/db/repos/danger-reports.repo"
import { createSocialRepo } from "@/lib/db/repos/social.repo"
import { createTestDatabase, type TestDatabase } from "@/lib/db/testing"
import { FIELD_CHECKS } from "@/lib/report-field-check"

const owner: Actor = { kind: "user", id: "user-1", email: null, isAdmin: false }
const reader: Actor = { kind: "user", id: "user-2", email: null, isAdmin: false }

describe("コメントでの現地確認", () => {
  let database: TestDatabase
  let reportId: string
  let repo: ReturnType<typeof createSocialRepo>

  beforeEach(async () => {
    database = createTestDatabase()
    const db = database.db as unknown as AppDb
    repo = createSocialRepo(db)
    const report = await createDangerReportsRepo(db).create(owner, {
      title: "Crosswalk", dangerType: "traffic", dangerLevel: 3, latitude: 35.68, longitude: 139.76,
    })
    reportId = report.id
  })
  afterEach(() => database.sqlite.close())

  it("未公開の地点や未ログインでの記録を許可しない", async () => {
    await expect(repo.addComment(reader, reportId, "", null, "ongoing")).rejects.toThrow()
    await expect(repo.addComment(owner, reportId, "", null, "cleared")).rejects.toThrow()
    await expect(repo.addComment({ kind: "anon" }, reportId, "", null, "request")).rejects.toThrow()
  })

  it("確認の文章はサーバー側の定型文。通常の同文コメントと区別し公開状態は変えない", async () => {
    database.sqlite.prepare("UPDATE danger_reports SET status = 'approved' WHERE id = ?").run(reportId)
    await repo.addComment(reader, reportId, FIELD_CHECKS.cleared.content)
    await repo.addComment(reader, reportId, "", null, "request")
    await repo.addComment(reader, reportId, "書き換え", "bad", "cleared")
    const comments = await repo.listComments({ kind: "anon" }, reportId)
    expect(comments).toHaveLength(3)
    expect(comments).toEqual(expect.arrayContaining([
      expect.objectContaining({ fieldCheck: null, content: FIELD_CHECKS.cleared.content }),
      expect.objectContaining({ fieldCheck: "request", content: FIELD_CHECKS.request.content }),
      expect.objectContaining({ fieldCheck: "cleared", content: FIELD_CHECKS.cleared.content, parentCommentId: null }),
    ]))
    expect(database.sqlite.prepare("SELECT status FROM danger_reports WHERE id = ?").get(reportId)).toEqual({ status: "approved" })
  })
})
