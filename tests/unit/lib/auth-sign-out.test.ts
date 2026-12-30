import { createBrowserClient } from "@supabase/ssr"
import { describe, expect, it, vi } from "vitest"

import { DEMO_ACCOUNT_EMAIL } from "@/lib/auth/demo-account"
import { endDemoSession, signOut } from "@/lib/auth/sign-out"

function client(email: string | null) {
  const calls = {
    getSession: vi.fn(async () => ({ data: { session: email ? { user: { email } } : null }, error: null })),
    signOut: vi.fn(async () => ({ error: null })),
  }
  return { calls, supabase: { auth: calls } as unknown as Parameters<typeof signOut>[0] }
}

describe("ログアウトする範囲", () => {
  it("デモはみんなで同じアカウントを使うので、この端末だけにする", async () => {
    const { calls, supabase } = client(DEMO_ACCOUNT_EMAIL)
    await expect(signOut(supabase)).resolves.toEqual({ error: null })
    expect(calls.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" })
  })

  it.each(["mama@example.com", null])("自分のアカウントは、これまでどおり全部の端末からログアウトする(%s)", async (email) => {
    const { calls, supabase } = client(email)
    await signOut(supabase)
    expect(calls.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "global" })
  })
})

describe("登録の前にデモを終える", () => {
  it("デモのときだけ、この端末のログインを終える", async () => {
    const demo = client(DEMO_ACCOUNT_EMAIL)
    await endDemoSession(demo.supabase)
    expect(demo.calls.signOut).toHaveBeenCalledExactlyOnceWith({ scope: "local" })
  })

  it.each(["mama@example.com", null])("自分のアカウントのログインには触らない(%s)", async (email) => {
    const { calls, supabase } = client(email)
    await endDemoSession(supabase)
    expect(calls.signOut).not.toHaveBeenCalled()
  })
})

describe("登録の前にデモを終える(本物の Supabase のライブラリで、通信だけを差し替える)", () => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
  const demoLogin = {
    access_token: "access", refresh_token: "refresh", token_type: "bearer", expires_in: 3600,
    user: { id: "demo", email: DEMO_ACCOUNT_EMAIL, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
  }

  it.each([
    ["うまくいった", async () => new Response(null, { status: 204 })],
    ["サーバーが失敗した", async () => json({ message: "unavailable" }, 500)],
    ["通信できなかった", async () => { throw new TypeError("Failed to fetch") }],
  ])("ログアウトの通信が%sときも、この端末のデモは終わる", async (_name, logout: () => Promise<Response>) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const supabase = createBrowserClient("https://example.supabase.co", "anon", {
      isSingleton: false,
      global: { fetch: async (input) => (String(input).includes("/logout") ? logout() : json(demoLogin)) },
    })
    await supabase.auth.signInWithPassword({ email: DEMO_ACCOUNT_EMAIL, password: "demo" })
    expect((await supabase.auth.getSession()).data.session?.user.email).toBe(DEMO_ACCOUNT_EMAIL)

    await endDemoSession(supabase)

    expect((await supabase.auth.getSession()).data.session).toBeNull()
    expect(document.cookie).not.toMatch(/auth-token(\.\d+)?=[^;]/)
  })
})
