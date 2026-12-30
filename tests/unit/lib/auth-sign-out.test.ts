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
