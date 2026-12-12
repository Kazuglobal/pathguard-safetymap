// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import { GET, POST } from "@/app/api/safety-quest/notebooks/route"
import { newBook } from "@/lib/hunter/adventure/progress"

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(),
  demo: vi.fn(),
  read: vi.fn(),
  save: vi.fn(),
}))
vi.mock("@/lib/auth/actor", () => ({ getActor: mocks.getActor }))
vi.mock("@/lib/auth/demo-account", () => ({ isDemoAccountEmail: mocks.demo }))
vi.mock("@/lib/db/client", () => ({ getDb: vi.fn() }))
vi.mock("@/lib/db/repos/adventure.repo", () => ({ createAdventureRepo: () => mocks }))
vi.mock("@/lib/upstash-rate-limiter", () => ({
  checkApiRateLimit: async () => ({ success: true }),
  rateLimitedResponse: vi.fn(),
}))

const user = { kind: "user", id: "owner", email: null, isAdmin: false }
const book = newBook(0)
const confirmed = { owner: user.id, target: null, confirmed: true, revision: 0, book }
const request = (overrides: Record<string, unknown> = {}) =>
  new Request("https://example.test/api/safety-quest/notebooks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...confirmed, ...overrides }),
  })

describe("adventure notebooks API", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getActor.mockResolvedValue(user)
    mocks.demo.mockReturnValue(false)
  })
  it("excludes guests and shared accounts before reading or saving", async () => {
    mocks.getActor.mockResolvedValue({ kind: "anon" })
    expect((await GET()).status).toBe(401)
    expect((await POST(request())).status).toBe(401)
    mocks.getActor.mockResolvedValue(user)
    mocks.demo.mockReturnValue(true)
    expect((await GET()).status).toBe(403)
    expect((await POST(request())).status).toBe(403)
    expect(mocks.read).not.toHaveBeenCalled()
    expect(mocks.save).not.toHaveBeenCalled()
  })
  it("requires confirmation of the active account and only accepts a bounded notebook", async () => {
    expect((await POST(request({ confirmed: false }))).status).toBe(403)
    expect((await POST(request({ owner: "switched" }))).status).toBe(403)
    expect((await POST(request({ book: {} }))).status).toBe(400)
    expect((await POST(request({ revision: 0.5 }))).status).toBe(400)
    expect((await POST(request({ padding: "x".repeat(9000) }))).status).toBe(413)
    expect(mocks.save).not.toHaveBeenCalled()
  })
  it("does not cache records, strips unknown fields and reports conflicts", async () => {
    mocks.read.mockResolvedValue({ revision: 0, books: [] })
    const res = await GET()
    expect(res.headers.get("cache-control")).toContain("no-store")
    expect(await res.json()).toMatchObject({ owner: "owner", books: [] })
    mocks.save
      .mockResolvedValueOnce({ revision: 1, books: [book], saved: book })
      .mockResolvedValueOnce(null)
    expect((await POST(request({ book: { ...book, photo: "ignored", latitude: 0 } }))).status).toBe(200)
    expect(mocks.save).toHaveBeenCalledWith(user, 0, book, null)
    expect((await POST(request())).status).toBe(409)
  })
})
