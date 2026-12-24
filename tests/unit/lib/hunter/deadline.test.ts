import { describe, expect, it } from "vitest"

import { ANALYZE_BUDGET_MS, createDeadline } from "@/lib/hunter/deadline"

describe("createDeadline", () => {
  it("画面が待つ 95 秒より短い", () => {
    expect(ANALYZE_BUDGET_MS).toBeLessThan(95_000)
  })
  it("残り時間の中でだけ許し、足りなければ始めさせない", () => {
    let now = 0
    const deadline = createDeadline(50_000, () => now)
    expect(deadline.allow(35_000, 6_000)).toBe(35_000)
    now = 30_000
    expect(deadline.allow(35_000, 6_000)).toBe(20_000)
    now = 45_000
    expect(deadline.allow(35_000, 6_000)).toBeNull()
    now = 90_000
    expect(deadline.remaining()).toBe(0)
  })
})
