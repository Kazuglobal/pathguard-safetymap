import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { formatNewsDate } from "@/lib/school-route-news"

describe("formatNewsDate", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("formats recent timestamps as absolute dates instead of relative freshness labels", () => {
    vi.setSystemTime(new Date("2026-03-08T12:00:00+09:00"))

    expect(formatNewsDate("2026-03-08T11:30:00+09:00")).toBe("2026.03.08")
  })

  it("公開日の表示をサーバー・端末とも日本時間に統一する", () => {
    expect(formatNewsDate("2026-12-19T22:15:00Z")).toBe("2026.12.20")
    expect(formatNewsDate("2026-12-20T07:15:00+09:00")).toBe("2026.12.20")
  })
})
