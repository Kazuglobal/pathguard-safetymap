import { createBrowserClient } from "@supabase/ssr"
import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * メールのリンクで本人を確かめられたかの見分け。本物の Supabase のライブラリを使い、通信だけを差し替える
 * (ライブラリの更新で、使えたリンクの印の付き方が変わったら、ここで気づけるように)。
 */
const LINK = "/reset-password?code=from-mail"
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
const newSession = () => ({
  access_token: "access", refresh_token: "refresh", token_type: "bearer", expires_in: 3600,
  user: { id: "u1", email: "mama@example.com", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
})

const makeClient = (fetch: () => Promise<Response>) =>
  createBrowserClient("https://example.supabase.co", "anon", { isSingleton: false, global: { fetch } })

/** このブラウザから、再設定のメールを送っておく(リンクを使うのに要る情報が、このブラウザに残る) */
const requestMail = () => makeClient(async () => json({})).auth.resetPasswordForEmail("mama@example.com")

/** ページを開き、リンクの処理が終わるまで待つ */
async function open(path: string, tokenResponse: () => Response = () => json(newSession())) {
  vi.resetModules()
  const { isAuthLinkUnused, rememberAuthLinkResult } = await import("@/lib/auth/auth-link")
  window.history.replaceState({}, "", path)
  const client = makeClient(async () => tokenResponse())
  rememberAuthLinkResult(client)
  const { data } = await client.auth.getSession()
  await new Promise((resolve) => setTimeout(resolve, 0))
  return { client, unused: isAuthLinkUnused, email: data.session?.user.email }
}

describe("メールのリンクで本人を確かめられたか", () => {
  beforeEach(() => {
    for (const cookie of document.cookie.split("; ")) document.cookie = `${cookie.split("=")[0]}=; max-age=0; path=/`
  })

  it("使えたリンクなら、確かめられたと分かる(Supabase が URL から code を消す)", async () => {
    await requestMail()
    const page = await open(LINK)

    expect(page.email).toBe("mama@example.com")
    expect(window.location.search).toBe("")
    await expect(page.unused()).resolves.toBe(false)
  })

  it("端末が遅くて、開いたときの URL があとから書き戻されても、使えたリンクの人を止めない", async () => {
    await requestMail()
    const page = await open(LINK)
    window.history.replaceState({}, "", LINK)

    await expect(page.unused()).resolves.toBe(false)
  })

  it("リンクを使わずに開いたときは、止めない", async () => {
    await expect((await open("/reset-password")).unused()).resolves.toBe(false)
  })

  it("メールを送ったのとは別のブラウザで開いたリンクは、使えていない", async () => {
    await expect((await open(LINK)).unused()).resolves.toBe(true)
  })

  it("期限切れのリンクを開いたまま、別のタブでほかの人のリンクが使えても、使えていないまま", async () => {
    const expired = "/reset-password?error=access_denied&error_code=otp_expired"
    const page = await open(expired)
    const heard = vi.fn()
    page.client.auth.onAuthStateChange(heard)

    await requestMail()
    await open(LINK)

    // Supabase は、ほかのタブにも同じ知らせを送る
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith("PASSWORD_RECOVERY", expect.anything()))
    await expect(page.unused()).resolves.toBe(true)
  })

  it("期限切れなどで断られたリンクは、使えていない", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    await requestMail()
    await expect((await open(LINK, () => json({ code: "flow_state_expired", message: "expired" }, 403))).unused()).resolves.toBe(true)
  })

  it.each([
    "/reset-password?error=access_denied&error_code=otp_expired",
    "/reset-password#error=access_denied&error_code=otp_expired",
    "/reset-password?error_description=expired",
    "/reset-password#error_code=otp_expired",
    "/reset-password#access_token=a&refresh_token=b&expires_in=3600&token_type=bearer&type=recovery",
  ])("%s で戻ってきたリンクは、使えていない", async (path) => {
    await expect((await open(path)).unused()).resolves.toBe(true)
  })
})
