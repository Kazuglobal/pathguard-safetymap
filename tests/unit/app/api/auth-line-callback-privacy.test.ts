// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  cookieValues: new Map<string, string>(),
  createUser: vi.fn(),
  findUser: vi.fn(),
  generateLink: vi.fn(),
  updateUserById: vi.fn(),
  verifyOtp: vi.fn(),
  exchangeAndVerifyLineCode: vi.fn(),
}))

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (mocks.cookieValues.has(name) ? { value: mocks.cookieValues.get(name) } : undefined),
    delete: (name: string) => { mocks.cookieValues.delete(name) },
  }),
}))
vi.mock("@/lib/supabase-admin", () => ({
  findSupabaseAuthUserByEmail: mocks.findUser,
  getSupabaseAdmin: () => ({
    auth: { admin: { createUser: mocks.createUser, generateLink: mocks.generateLink, updateUserById: mocks.updateUserById } },
  }),
}))
vi.mock("@/lib/supabase-server", () => ({
  createServerClient: async () => ({ auth: { verifyOtp: mocks.verifyOtp } }),
}))
vi.mock("@/lib/auth/line", () => ({
  getLineCredentials: () => ({ channelId: "channel", channelSecret: "secret" }),
  syntheticLineEmail: () => "line-synthetic@line.auth.local",
  exchangeAndVerifyLineCode: mocks.exchangeAndVerifyLineCode,
}))

import { GET } from "@/app/api/auth/line/callback/route"

const LINE_USER_ID = "U-line-user"
const LINE_BINDING = { pathguard_line_subject: LINE_USER_ID }
const SYNTHETIC_EMAIL = "line-synthetic@line.auth.local"

function mockLinkedUser(userMetadata: Record<string, unknown> = {}, email = SYNTHETIC_EMAIL) {
  mocks.generateLink.mockResolvedValue({
    data: { user: { id: "user-1", email, app_metadata: LINE_BINDING, user_metadata: userMetadata }, properties: { hashed_token: "hash" } },
    error: null,
  })
  mocks.verifyOtp.mockResolvedValue({ data: { user: { id: "user-1", user_metadata: userMetadata } }, error: null })
}

function callback() {
  return GET(new Request("https://path-guardian.com/api/auth/line/callback?code=abc&state=state-1"))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.cookieValues = new Map([
    ["pg_line_state", "state-1"],
    ["pg_line_nonce", "nonce-1"],
    ["pg_line_next", "/routes"],
  ])
  mocks.exchangeAndVerifyLineCode.mockResolvedValue({ userId: LINE_USER_ID })
  mocks.createUser.mockResolvedValue({ data: { user: { id: "user-1", email: SYNTHETIC_EMAIL, app_metadata: LINE_BINDING } }, error: null })
  mocks.findUser.mockResolvedValue({ id: "user-1", email: SYNTHETIC_EMAIL, app_metadata: LINE_BINDING })
  mockLinkedUser()
  mocks.updateUserById.mockResolvedValue({ data: {}, error: null })
})

describe("LINE ログインは表示名・アイコンを預からない(UIUX改装 項目55・62)", () => {
  it("新しいユーザーは LINE ユーザーIDだけを持つ(名前・アイコンを入れない)", async () => {
    const response = await callback()

    expect(response.headers.get("location")).toBe("https://path-guardian.com/routes")
    expect(mocks.createUser).toHaveBeenCalledWith(expect.objectContaining({
      app_metadata: LINE_BINDING,
    }))
    expect(mocks.createUser.mock.calls[0][0]).not.toHaveProperty("user_metadata")
    // 消すものが無いので更新は呼ばない
    expect(mocks.updateUserById).not.toHaveBeenCalled()
  })

  it("以前のログインで保存した表示名・アイコンは、次のログインで消す(LINE ユーザーIDは残す)", async () => {
    const oldMetadata = { provider: "line", line_user_id: LINE_USER_ID, name: "はなこ", full_name: "はなこ", avatar_url: "https://profile.line-scdn.net/a" }
    mocks.createUser.mockResolvedValue({ error: { code: "email_exists", message: "already registered" } })
    mockLinkedUser(oldMetadata)

    const response = await callback()

    expect(response.headers.get("location")).toBe("https://path-guardian.com/routes")
    expect(mocks.updateUserById).toHaveBeenCalledWith("user-1", {
      user_metadata: { name: null, full_name: null, avatar_url: null },
    })
  })

  it("消すのに失敗してもログインは成立させる", async () => {
    const oldMetadata = { provider: "line", line_user_id: LINE_USER_ID, name: "はなこ" }
    mocks.createUser.mockResolvedValue({ error: { code: "email_exists", message: "already registered" } })
    mockLinkedUser(oldMetadata)
    mocks.updateUserById.mockRejectedValue(new Error("network"))
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined)

    const response = await callback()

    expect(response.headers.get("location")).toBe("https://path-guardian.com/routes")
    expect(consoleError).toHaveBeenCalledWith("LINE login: failed to remove stored profile name/icon")
    consoleError.mockRestore()
  })
})

describe("LINE の本人確認", () => {
  function mockExistingUser(
    email: string,
    appMetadata: Record<string, unknown> = {},
    emailConfirmedAt: string | null = "2026-07-01T00:00:00Z",
  ) {
    mocks.createUser.mockResolvedValue({ error: { code: "email_exists" } })
    mocks.findUser.mockResolvedValue({
      id: "user-1", email, email_confirmed_at: emailConfirmedAt, app_metadata: appMetadata,
    })
  }

  it("検証済み LINE ID から導出した合成メールの旧アカウントを同じ ID のまま移行する", async () => {
    mockExistingUser(SYNTHETIC_EMAIL)
    mocks.updateUserById.mockResolvedValue({
      data: { user: { id: "user-1", email: SYNTHETIC_EMAIL, app_metadata: LINE_BINDING } },
      error: null,
    })

    const response = await callback()

    expect(response.headers.get("location")).toBe("https://path-guardian.com/routes")
    expect(mocks.updateUserById).toHaveBeenCalledWith("user-1", { app_metadata: LINE_BINDING })
    expect(mocks.updateUserById.mock.invocationCallOrder[0]).toBeLessThan(mocks.generateLink.mock.invocationCallOrder[0])
  })

  it("同じ合成メールの既存アカウントでも、メールが未確認なら移行しない", async () => {
    mockExistingUser(SYNTHETIC_EMAIL, {}, null)

    const response = await callback()

    expect(response.headers.get("location")).toBe("https://path-guardian.com/login?error=line_email_in_use")
    expect(mocks.updateUserById).not.toHaveBeenCalled()
    expect(mocks.generateLink).not.toHaveBeenCalled()
    expect(mocks.verifyOtp).not.toHaveBeenCalled()
  })

  it("合成メールの紐付けを確定できないときはセッションを発行しない", async () => {
    mockExistingUser(SYNTHETIC_EMAIL)
    mocks.updateUserById.mockResolvedValue({ data: { user: null }, error: new Error("update failed") })
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    try {
      const response = await callback()
      expect(response.headers.get("location")).toBe("https://path-guardian.com/login?error=line_login_failed")
      expect(mocks.generateLink).not.toHaveBeenCalled()
      expect(mocks.verifyOtp).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
    }
  })

  it.each([
    { deliveredEmail: "line@example.test", accountEmail: "line@example.test", appMetadata: {} },
    { deliveredEmail: undefined, accountEmail: "other@line.auth.local", appMetadata: {} },
    { deliveredEmail: undefined, accountEmail: SYNTHETIC_EMAIL, appMetadata: { pathguard_line_subject: "U-other" } },
  ])("合成メールとの一致または未紐付けの条件を満たさないと移行しない ($accountEmail)", async ({ deliveredEmail, accountEmail, appMetadata }) => {
    mocks.exchangeAndVerifyLineCode.mockResolvedValue({ userId: LINE_USER_ID, email: deliveredEmail })
    mockExistingUser(accountEmail, appMetadata)

    const response = await callback()

    expect(response.headers.get("location")).toBe("https://path-guardian.com/login?error=line_email_in_use")
    expect(mocks.updateUserById).not.toHaveBeenCalled()
    expect(mocks.generateLink).not.toHaveBeenCalled()
    expect(mocks.verifyOtp).not.toHaveBeenCalled()
  })

  it.each([
    { name: "既存アカウントの旧メタデータ", creationFailed: true, appMetadata: {} },
    { name: "既存アカウントの別の紐付け", creationFailed: true, appMetadata: { pathguard_line_subject: "U-other" } },
    { name: "新規作成後の紐付け欠落", creationFailed: false, appMetadata: {} },
  ])("$name ではセッションを発行しない", async ({ creationFailed, appMetadata }) => {
    mocks.exchangeAndVerifyLineCode.mockResolvedValue({ userId: LINE_USER_ID, email: "line@example.test" })
    const account = {
      id: "user-1", email: "line@example.test", app_metadata: appMetadata,
      user_metadata: { provider: "line", line_user_id: LINE_USER_ID },
    }
    mocks.createUser.mockResolvedValue(creationFailed
      ? { error: { code: "email_exists" } }
      : { data: { user: account }, error: null })
    mocks.findUser.mockResolvedValue(account)
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    try {
      const response = await callback()
      expect(response.headers.get("location")).toBe("https://path-guardian.com/login?error=line_email_in_use")
      expect(mocks.generateLink).not.toHaveBeenCalled()
      expect(mocks.verifyOtp).not.toHaveBeenCalled()
      expect(mocks.updateUserById).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it("実メールで登録した LINE アカウントも紐付け確認の後にログインできる", async () => {
    const email = "line@example.test"
    mocks.exchangeAndVerifyLineCode.mockResolvedValue({ userId: LINE_USER_ID, email: "Line@Example.TEST" })
    mockExistingUser(email, LINE_BINDING)
    mockLinkedUser({}, email)

    const response = await callback()
    expect(response.headers.get("location")).toBe("https://path-guardian.com/routes")
    expect(mocks.findUser).toHaveBeenCalledWith(email)
    expect(mocks.findUser.mock.invocationCallOrder[0]).toBeLessThan(mocks.generateLink.mock.invocationCallOrder[0])
    expect(mocks.verifyOtp).toHaveBeenCalledOnce()
  })

  it("発行されたリンクが別のアカウントを指していたらセッションを発行しない", async () => {
    mocks.generateLink.mockResolvedValue({
      data: {
        user: { id: "different-user", email: SYNTHETIC_EMAIL, app_metadata: LINE_BINDING },
        properties: { hashed_token: "hash" },
      },
      error: null,
    })

    const response = await callback()
    expect(response.headers.get("location")).toBe("https://path-guardian.com/login?error=line_login_failed")
    expect(mocks.verifyOtp).not.toHaveBeenCalled()
  })
})
