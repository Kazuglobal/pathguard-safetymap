// @vitest-environment node
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ counts: vi.fn(), send: vi.fn(), subs: vi.fn(), auth: vi.fn() }))
vi.mock("@/lib/cron-auth", () => ({ verifyCronSecret: mocks.auth }))
vi.mock("@/lib/auth/service-actor", () => ({ getServiceActor: () => ({ kind: "service" }) }))
vi.mock("@/lib/db/repos/push.repo", () => ({
  listDigestLocalAlerts: async () => [], coverPendingLocalAlerts: async () => [], getWeeklyCounts: mocks.counts,
}))
vi.mock("@/lib/web-push", () => ({ fetchAllPushSubscriptions: mocks.subs, sendPushToSubscriptions: mocks.send }))
vi.mock("@/lib/school-route-news", () => ({ getTodaysDigest: () => ({ date: "2026-12-28", nationalCount: 1 }) }))

import { GET } from "@/app/api/cron/daily-news-digest/route"

const subscribed = { id: "one", prefecture: "東京都", notification_preferences: { weekly_digest: true, daily_digest: false } }
const existing = { id: "two", prefecture: "東京都", notification_preferences: { daily_digest: true } }
const national = { id: "three", prefecture: null, notification_preferences: { weekly_digest: true } }
const run = () => GET(new NextRequest("http://localhost/api/cron/daily-news-digest"))

describe("日本時間の週次まとめ", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-27T22:30:00.000Z"))
    mocks.send.mockResolvedValue(1)
    mocks.subs.mockResolvedValue([subscribed, existing, national])
    mocks.counts.mockResolvedValue({
      reports: [{ prefecture: "東京都", total: 3 }, { prefecture: "京都府", total: 2 }],
      alerts: [{ prefecture: "京都府", total: 1 }],
    })
  })
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

  it("月曜7時半は週次を希望する端末だけに登録地域または全国の過去7日間を通知する", async () => {
    const response = await run()
    expect((await response.json()).weeklyNotified).toBe(2)
    expect(mocks.counts).toHaveBeenCalledWith({ kind: "service" }, "2026-12-20T22:30:00.000Z", "2026-12-27T22:30:00.000Z")
    expect(mocks.send).toHaveBeenCalledWith([subscribed], expect.objectContaining({
      body: expect.stringMatching(/公開報告は3件.*アラートは0件/), tag: "weekly-digest-2026-12-28",
    }), "weekly_digest")
    expect(mocks.send).toHaveBeenCalledWith([national], expect.objectContaining({
      body: expect.stringMatching(/公開報告は5件.*アラートは1件/),
    }), "weekly_digest")
  })

  it("週次集計が失敗しても、日次の送信結果を返して再送を防ぐ", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    mocks.counts.mockRejectedValueOnce(new Error("unavailable"))
    const response = await run()
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ notified: 2, weeklyNotified: null })
    expect(log).toHaveBeenCalledWith("daily-news-digest.weekly", expect.any(Object))
    expect(mocks.send.mock.calls.every(([, , key]) => key === "daily_digest")).toBe(true)
  })

  it("希望者がいない場合と月曜以外は週次集計・送信を行わない", async () => {
    mocks.subs.mockResolvedValueOnce([existing])
    await run()
    vi.setSystemTime(new Date("2026-12-28T22:30:00Z"))
    await run()
    expect(mocks.counts).not.toHaveBeenCalled()
    expect(mocks.send.mock.calls.every(([, , key]) => key === "daily_digest")).toBe(true)
  })
})
