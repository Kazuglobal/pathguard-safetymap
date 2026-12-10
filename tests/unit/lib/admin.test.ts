import { afterEach, describe, expect, it, vi } from "vitest"

import { isAdminUser } from "@/lib/admin"

const email_confirmed_at = "2026-01-01T00:00:00.000Z"

describe("admin helpers", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("authorizes only confirmed, configured admin emails", () => {
    vi.stubEnv("ADMIN_EMAILS", "admin@example.com, second@example.com")

    expect(isAdminUser({ email: "admin@example.com", email_confirmed_at })).toBe(true)
    expect(isAdminUser({ email: "SECOND@example.com", email_confirmed_at })).toBe(true)
    expect(isAdminUser({ email: "admin@example.com" })).toBe(false)
    expect(isAdminUser({ email: "member@example.com", email_confirmed_at })).toBe(false)
  })

  it("does not treat caller-controlled role values as admin authority", () => {
    vi.stubEnv("ADMIN_EMAILS", "admin@example.com")
    const callerControlledProfile = {
      email: "member@example.com",
      email_confirmed_at,
      role: "admin",
    }

    expect(isAdminUser(callerControlledProfile)).toBe(false)
  })
})
