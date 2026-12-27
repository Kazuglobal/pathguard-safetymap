import { beforeEach, describe, expect, it, vi } from "vitest"

const sentry = vi.hoisted(() => ({ captureMessage: vi.fn() }))
vi.mock("@sentry/nextjs", () => sentry)

import { logAnalyzeFallback, logReviewMissing, logSurveyMissing } from "@/lib/hunter/observability"

beforeEach(() => {
  sentry.captureMessage.mockReset()
  vi.spyOn(console, "warn").mockClear().mockImplementation(() => undefined)
})

describe("解析の記録", () => {
  it.each([
    ["ガイド表示", () => logAnalyzeFallback("ai_error", "sess"), { event: "hunter_analyze_fallback", reason: "ai_error", sessionId: "sess" }, "hunter_analyze_fallback:ai_error"],
    ["見直しなし", () => logReviewMissing("sess"), { event: "hunter_review_missing", sessionId: "sess" }, "hunter_review_missing"],
    ["片方の担当が答えられなかった", () => logSurveyMissing(["path"], "sess"), { event: "hunter_survey_missing", surveys: ["path"], sessionId: "sess" }, "hunter_survey_missing"],
  ])("%s: 種類とセッションの番号だけを、ログと Sentry に残す", async (_name, log, line, message) => {
    log()
    expect(vi.mocked(console.warn).mock.calls).toEqual([[JSON.stringify(line)]])
    await vi.waitFor(() => expect(sentry.captureMessage).toHaveBeenCalledWith(message, expect.objectContaining({ level: "warning", extra: { sessionId: "sess" } })))
  })

  it("どちらの担当が答えられなかったかで、Sentry を絞り込める", async () => {
    logSurveyMissing(["path"], "sess")
    await vi.waitFor(() =>
      expect(sentry.captureMessage).toHaveBeenCalledWith("hunter_survey_missing", expect.objectContaining({ tags: { feature: "hunter", hunter_missing_survey: "path" } })),
    )
  })

  it("Sentry が失敗しても、呼び出し側には伝えない", async () => {
    sentry.captureMessage.mockImplementation(() => { throw new Error("down") })
    expect(() => logReviewMissing("sess")).not.toThrow()
    await vi.waitFor(() => expect(sentry.captureMessage).toHaveBeenCalled())
  })
})
