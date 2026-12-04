// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { findSupabaseAuthUserByEmail } from "@/lib/supabase-admin"

const user = {
  id: "27c4becd-b20c-4c4a-8f34-2942a96f105e",
  email: "line_user@example.test",
  app_metadata: { pathguard_line_subject: "line-subject" },
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://auth.example.test")
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-placeholder")
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("Supabase Auth email lookup", () => {
  it("uses a bounded, read-only lookup and selects only an exact email match", async () => {
    const fetchAuth = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ users: [
      { id: "459d7cc9-5382-40db-afc8-e225dde0323e", email: `extra-${user.email}`, app_metadata: null },
      user,
    ] }))
    vi.stubGlobal("fetch", fetchAuth)

    await expect(findSupabaseAuthUserByEmail(user.email.toUpperCase())).resolves.toEqual(user)
    const [request, options] = fetchAuth.mock.calls[0]
    const url = new URL(request as URL)
    expect(url.origin + url.pathname).toBe("https://auth.example.test/auth/v1/admin/users")
    expect(url.searchParams.get("filter")).toBe("line\\_user@example.test")
    expect(url.searchParams.get("per_page")).toBe("20")
    expect(options).toMatchObject({ cache: "no-store", redirect: "error" })
    expect(options?.method ?? "GET").toBe("GET")
  })

  it("rejects an ambiguous match", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ users: [
      user,
      { ...user, id: "459d7cc9-5382-40db-afc8-e225dde0323e" },
    ] })))
    await expect(findSupabaseAuthUserByEmail(user.email)).resolves.toBeNull()
  })
})
