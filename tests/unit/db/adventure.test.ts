// @vitest-environment node
import { describe, expect, it } from "vitest"
import { createAdventureRepo } from "@/lib/db/repos/adventure.repo"
import { createTestDatabase } from "@/lib/db/testing"
import type { AppDb } from "@/lib/db/client"
import { newBook, record } from "@/lib/hunter/adventure/progress"
import { deleteAccountRows } from "@/lib/account-deletion"

describe("adventure shelf transfers", () => {
  it("isolates children and accounts, rejects stale revisions, and removes only the owner on withdrawal", async () => {
    const test = createTestDatabase()
    try {
      const db = test.db as unknown as AppDb
      const repo = createAdventureRepo(db)
      const owner = { kind: "user", id: "one", isAdmin: false, email: null } as const
      const other = { ...owner, id: "two" }
      const first = record(newBook(0), { id: 1, x: 12, y: 43, action: 0, prediction: 0, hint: false })
      const second = newBook(0)
      expect(await repo.save(owner, 0, first, null)).toBeTruthy()
      expect(await repo.save(owner, 0, first, null)).toBeNull()
      expect(await repo.save(other, 0, second, first.id)).toBeNull()
      expect((await repo.read(other)).books).toEqual([])
      expect((await repo.save(owner, 1, second, null))?.saved.symbol).toBe(1)
      expect((await repo.save(owner, 2, first, first.id))?.books).toHaveLength(2)
      expect((await repo.read(owner)).books[1].records).toEqual([])
      expect(await repo.save(other, 0, second, null)).toBeTruthy()
      await deleteAccountRows(db, owner.id)
      expect((await repo.read(owner)).books).toEqual([])
      expect((await repo.read(other)).books).toHaveLength(1)
    } finally {
      test.sqlite.close()
    }
  })
})
