import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  slidingWindow: vi.fn(() => ({ kind: "sliding-window" })),
  limit: vi.fn(async () => ({ success: true, reset: Date.now() + 1_000 })),
  eval: vi.fn(async () => [1, 1]),
  mget: vi.fn(async (): Promise<(number | null)[]> => []),
  prefixes: [] as string[],
  redisOptions: [] as Array<{ url: string; token: string }>,
  moduleError: null as Error | null,
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock("@upstash/ratelimit", () => ({
  get Ratelimit() {
    if (mocks.moduleError) throw mocks.moduleError
    return class FakeRatelimit {
      static slidingWindow = mocks.slidingWindow
      constructor(options: { prefix: string }) {
        mocks.prefixes.push(options.prefix)
      }
      limit = mocks.limit
    }
  },
}))

vi.mock("@upstash/redis", () => ({
  Redis: class FakeRedis {
    eval = mocks.eval
    mget = mocks.mget
    constructor(options: { url: string; token: string }) {
      mocks.redisOptions.push(options)
    }
  },
}))

vi.mock("@sentry/nextjs", () => ({
  captureException: mocks.captureException,
  captureMessage: mocks.captureMessage,
}))

describe("checkImageGenerationRateLimit", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    // 前のテストの「1回だけ失敗させる」設定を残さない
    mocks.limit.mockReset().mockImplementation(async () => ({ success: true, reset: Date.now() + 1_000 }))
    mocks.eval.mockReset().mockImplementation(async () => [1, 1])
    mocks.prefixes.length = 0
    mocks.redisOptions.length = 0
    process.env.UPSTASH_REDIS_REST_URL = "https://example.invalid"
    process.env.UPSTASH_REDIS_REST_TOKEN = "test-token"
    mocks.moduleError = null
  })

  afterEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    delete process.env.IMAGE_GENERATION_RATE_LIMIT_REQUESTS
    delete process.env.IMAGE_GENERATION_RATE_LIMIT_WINDOW_SECONDS
    delete process.env.AI_DAILY_RATE_LIMIT
    delete process.env.MAPBOX_DAILY_RATE_LIMIT
    delete process.env.IMAGE_PROCESS_DAILY_RATE_LIMIT
    delete process.env.RATE_LIMIT_NAMESPACE
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it("allows the image window to be adjusted through bounded environment settings", async () => {
    process.env.IMAGE_GENERATION_RATE_LIMIT_REQUESTS = "7"
    process.env.IMAGE_GENERATION_RATE_LIMIT_WINDOW_SECONDS = "120"
    const { checkImageGenerationRateLimit } = await import(
      "@/lib/upstash-rate-limiter"
    )

    await checkImageGenerationRateLimit("generate-image:user-1")

    expect(mocks.slidingWindow).toHaveBeenCalledWith(7, "120 s")
  })

  it("uses a 20 request sliding window so the 14-image batch can complete", async () => {
    const { checkImageGenerationRateLimit } = await import(
      "@/lib/upstash-rate-limiter"
    )

    await checkImageGenerationRateLimit("hazard-image:user-1")

    expect(mocks.slidingWindow).toHaveBeenCalledWith(20, "300 s")
    expect(mocks.limit).toHaveBeenCalledWith("hazard-image:user-1")
  })

  it("checks the pace without using up the day's pictures or the app-wide budget", async () => {
    vi.stubEnv("GLOBAL_IMAGE_GENERATION_DAY_UNITS", "500")
    const { checkImageGenerationRateLimit } = await import("@/lib/upstash-rate-limiter")
    await expect(checkImageGenerationRateLimit("generate-image:user-1")).resolves.toEqual({ success: true })
    expect(mocks.eval).not.toHaveBeenCalled()
  })

  describe("how many pictures one person can make in a day", () => {
    const MIDNIGHT = Date.parse("2026-09-04T15:00:00Z") // 日本時間の 0 時
    beforeEach(() => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date("2026-09-04T01:00:00Z"))
    })
    afterEach(() => vi.useRealTimers())

    it("allows 40, counted together for both ways of making pictures, along with the app-wide budget", async () => {
      vi.stubEnv("GLOBAL_IMAGE_GENERATION_DAY_UNITS", "500")
      const { reserveImageGeneration } = await import("@/lib/upstash-rate-limiter")
      await expect(reserveImageGeneration("user-1")).resolves.toEqual({ success: true })
      expect(mocks.eval.mock.calls[0].slice(1)).toEqual([
        ["production:paid:daily:image-generation:2026-09-04:user-1", "production:shared:image-generation:DAY:2026-09-04"],
        ["1", "40", String(MIDNIGHT), "500", String(MIDNIGHT)],
      ])
    })

    it("follows the setting up to 200, and falls back to 40 when it cannot be read", async () => {
      const { reserveImageGeneration } = await import("@/lib/upstash-rate-limiter")
      for (const setting of ["10", "150", "5000", "0", "たくさん"]) {
        vi.stubEnv("IMAGE_GENERATION_DAILY_RATE_LIMIT", setting)
        await reserveImageGeneration("user-1")
      }
      expect(mocks.eval.mock.calls.map((call) => call[2][1])).toEqual(["10", "150", "200", "40", "40"])
    })

    it("stops before asking Redis when the app-wide budget is 0, and does not promise tomorrow", async () => {
      vi.stubEnv("GLOBAL_IMAGE_GENERATION_DAY_UNITS", "0")
      const { checkImageGenerationRateLimit, reserveImageGeneration } = await import("@/lib/upstash-rate-limiter")
      await expect(checkImageGenerationRateLimit("generate-image:user-1")).resolves.toEqual({ success: false, reset: MIDNIGHT })
      await expect(reserveImageGeneration("user-1")).resolves.toEqual({ success: false, reset: MIDNIGHT })
      expect(mocks.limit).not.toHaveBeenCalled()
      expect(mocks.eval).not.toHaveBeenCalled()
    })

    it("says that the person's own day is used up only when that is what stopped it", async () => {
      vi.stubEnv("GLOBAL_IMAGE_GENERATION_DAY_UNITS", "500")
      vi.spyOn(console, "error").mockImplementation(() => undefined)
      const { reserveImageGeneration } = await import("@/lib/upstash-rate-limiter")
      mocks.eval.mockResolvedValueOnce([0, 1]).mockResolvedValueOnce([0, 2]).mockRejectedValueOnce(new Error("down"))
      await expect(reserveImageGeneration("user-1")).resolves.toEqual({ success: false, reset: MIDNIGHT, daily: true })
      await expect(reserveImageGeneration("user-1")).resolves.toEqual({ success: false, reset: MIDNIGHT })
      await expect(reserveImageGeneration("user-1")).resolves.toEqual({ success: false, unavailable: true })
    })
  })

  it("isolates a preview namespace when sharing a Redis database", async () => {
    process.env.RATE_LIMIT_NAMESPACE = "preview:pr-190"
    const { checkImageGenerationRateLimit } = await import(
      "@/lib/upstash-rate-limiter"
    )

    await checkImageGenerationRateLimit("hazard-image:user-1")

    expect(mocks.prefixes).toContain("preview:pr-190:image-generation")
  })

  it("keeps allow-all outside production when Upstash is not configured and reports it", async () => {
    vi.stubEnv("NODE_ENV", "development")
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { checkApiRateLimit } = await import(
      "@/lib/upstash-rate-limiter"
    )

    await expect(checkApiRateLimit("user-1")).resolves.toEqual({
      success: true,
    })
    expect(mocks.limit).not.toHaveBeenCalled()
    expect(consoleError).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(mocks.captureMessage).toHaveBeenCalledTimes(1))
    consoleError.mockRestore()
  })

  it("fails closed for paid and photo-upload limits without Upstash outside production", async () => {
    vi.stubEnv("NODE_ENV", "development")
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const {
      checkApiRateLimit,
      checkGeminiRateLimit,
      checkHazardAnalysisUploadRateLimit,
      checkImageGenerationRateLimit,
    } = await import("@/lib/upstash-rate-limiter")

    await expect(checkApiRateLimit("generate-prompts:user-1", { requireBackend: true })).resolves.toEqual({ success: false })
    await expect(checkGeminiRateLimit("user-1")).resolves.toEqual({ success: false })
    await expect(checkImageGenerationRateLimit("user-1")).resolves.toEqual({ success: false })
    await expect(checkHazardAnalysisUploadRateLimit("user-1")).resolves.toEqual({ success: false })
    expect(mocks.limit).not.toHaveBeenCalled()
  })

  it("limits abuse-report mails per person first, then in total, over 24 hours", async () => {
    const { checkAbuseReportMailLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkAbuseReportMailLimit("user-1")).resolves.toEqual({ success: true })
    expect(mocks.slidingWindow.mock.calls).toEqual([[5, "86400 s"], [20, "86400 s"]])
    expect(mocks.limit.mock.calls).toEqual([["user:user-1"], ["all"]])

    // 1人の上限を超えた分では、全体の枠を使わない
    mocks.limit.mockClear().mockResolvedValueOnce({ success: false, reset: 123 })
    await expect(checkAbuseReportMailLimit("user-1")).resolves.toEqual({ success: false, reset: 123 })
    expect(mocks.limit).toHaveBeenCalledTimes(1)
  })

  it("counts photo-upload attempts in their own namespace without charging provider usage", async () => {
    process.env.RATE_LIMIT_NAMESPACE = "preview:pr-190"
    const { checkHazardAnalysisUploadRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkHazardAnalysisUploadRateLimit("user-1")).resolves.toEqual({ success: true })
    expect(mocks.prefixes).toEqual(["preview:pr-190:hazard-analysis-upload"])
    expect(mocks.slidingWindow).toHaveBeenCalledWith(20, "60 s")
    expect(mocks.limit).toHaveBeenCalledWith("user-1")
    expect(mocks.eval).not.toHaveBeenCalled()
  })

  it("fails closed on paid limiter backend errors and timeouts outside production", async () => {
    vi.stubEnv("NODE_ENV", "development")
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    mocks.limit
      .mockRejectedValueOnce(new Error("Redis unavailable"))
      .mockResolvedValueOnce({ success: true, reset: 0, reason: "timeout" } as never)
    const { checkGeminiRateLimit, checkImageGenerationRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkGeminiRateLimit("user-1")).resolves.toEqual({ success: false, unavailable: true })
    await expect(checkImageGenerationRateLimit("user-1")).resolves.toEqual({ success: false, unavailable: true })
  })

  it("fails closed for every limiter in production when Upstash is not configured", async () => {
    vi.stubEnv("NODE_ENV", "production")
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const {
      checkApiRateLimit,
      checkGeminiRateLimit,
      checkImageGenerationRateLimit,
      checkPaidApiRateLimit,
    } = await import("@/lib/upstash-rate-limiter")

    await expect(checkApiRateLimit("api:user-1")).resolves.toEqual({ success: false })
    await expect(checkGeminiRateLimit("gemini:user-1")).resolves.toEqual({ success: false })
    await expect(checkImageGenerationRateLimit("image:user-1")).resolves.toEqual({ success: false })
    await expect(checkPaidApiRateLimit("ai", "user-1")).resolves.toEqual({ success: false })
  })

  it.each([
    ['UPSTASH_REDIS_REST_URL', '   '],
    ['UPSTASH_REDIS_REST_TOKEN', '\t'],
  ])('fails closed in production when %s is blank', async (name, value) => {
    vi.stubEnv('NODE_ENV', 'production')
    process.env[name] = value
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { checkApiRateLimit } = await import('@/lib/upstash-rate-limiter')

    await expect(checkApiRateLimit('api:user-1')).resolves.toEqual({ success: false })
    expect(mocks.limit).not.toHaveBeenCalled()
  })

  it("fails closed and reports once when an Upstash SDK import fails in production", async () => {
    vi.stubEnv("NODE_ENV", "production")
    mocks.moduleError = new Error("simulated module load failure")
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { checkApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkApiRateLimit("api:user-1")).resolves.toEqual({ success: false })
    await expect(checkApiRateLimit("api:user-2")).resolves.toEqual({ success: false })

    expect(consoleError).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(mocks.captureException).toHaveBeenCalledTimes(1))
    consoleError.mockRestore()
  })

  it("fails closed instead of throwing (no HTTP 500) when Upstash itself errors in production, and logs why each time", async () => {
    vi.stubEnv("NODE_ENV", "production")
    // SDK の HTTP エラーと同じ形: 文面の後ろに送ったコマンド(キー = 利用者 ID・IP 入り)が付く
    const upstashError = Object.assign(
      new Error('ERR max daily request limit exceeded, command was: [["evalsha","abc",3,"production:api:api:user-1:1700000000","203.0.113.5"]]'),
      { name: "UpstashError" },
    )
    mocks.limit.mockRejectedValueOnce(upstashError).mockRejectedValueOnce(upstashError)
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { checkApiRateLimit, checkGeminiRateLimit } = await import("@/lib/upstash-rate-limiter")

    // 「超えた」ではなく「問い合わせられなかった」と分かる形で止める(報告のルートは D1 へ進む)
    await expect(checkApiRateLimit("api:user-1")).resolves.toEqual({ success: false, unavailable: true })
    await expect(checkGeminiRateLimit("gemini:user-1")).resolves.toEqual({ success: false, unavailable: true })

    const lines = consoleError.mock.calls.map(([line]) => String(line))
    const errors = lines.filter((line) => line.includes("rate_limit_upstash_error"))
    expect(errors).toHaveLength(2)
    expect(errors[0]).toContain("UpstashError: ERR max daily request limit exceeded")
    expect(lines.join("\n")).not.toMatch(/user-1|203\.0\.113\.5|command was|evalsha/)
    await vi.waitFor(() => expect(mocks.captureException).toHaveBeenCalledWith(
      expect.objectContaining({ name: "UpstashError", message: "ERR max daily request limit exceeded" }),
      expect.objectContaining({ tags: expect.objectContaining({ rate_limit_fallback_reason: "upstash_error" }) }),
    ))
    expect(mocks.captureException).toHaveBeenCalledTimes(1)
    // Sentry にも利用者 ID・IP を渡さない
    expect(String(mocks.captureException.mock.calls[0][0].message)).not.toMatch(/user-1|203\.0\.113\.5/)
    consoleError.mockRestore()
  })

  it("never logs the Upstash URL, host or token even when the error message contains them", async () => {
    vi.stubEnv("NODE_ENV", "production")
    process.env.UPSTASH_REDIS_REST_URL = "https://secret-db.upstash.io"
    process.env.UPSTASH_REDIS_REST_TOKEN = "secret-token-value"
    mocks.limit.mockRejectedValueOnce(
      new Error("getaddrinfo ENOTFOUND secret-db.upstash.io (https://secret-db.upstash.io) auth secret-token-value"),
    )
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { checkApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkApiRateLimit("api:user-1")).resolves.toEqual({ success: false, unavailable: true })
    const logged = consoleError.mock.calls.map(([line]) => String(line)).join("\n")
    expect(logged).toContain("ENOTFOUND")
    expect(logged).not.toMatch(/secret-db|secret-token-value/)
    consoleError.mockRestore()
  })

  it("fails closed in production when Upstash answers too slowly (ratelimit returns success with reason 'timeout')", async () => {
    vi.stubEnv("NODE_ENV", "production")
    mocks.limit.mockResolvedValueOnce({ success: true, reset: 0, reason: "timeout" } as never)
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { checkGeminiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkGeminiRateLimit("gemini:user-1")).resolves.toEqual({ success: false, unavailable: true })
  })

  it("builds the Redis client from trimmed settings (a trailing newline no longer breaks every request)", async () => {
    vi.stubEnv("NODE_ENV", "production")
    process.env.UPSTASH_REDIS_REST_URL = "  https://example.invalid\n"
    const { checkApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkApiRateLimit("api:user-1")).resolves.toEqual({ success: true })
    expect(mocks.redisOptions.at(-1)).toEqual({ url: "https://example.invalid", token: "test-token" })
  })

  it("lets requests through outside production when Upstash errors (same as a missing configuration)", async () => {
    vi.stubEnv("NODE_ENV", "development")
    mocks.limit.mockRejectedValueOnce(new Error("fetch failed"))
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { checkApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkApiRateLimit("api:user-1")).resolves.toEqual({ success: true })
  })

  it("fails open and reports when an Upstash SDK import fails outside production", async () => {
    vi.stubEnv('NODE_ENV', 'development')
    mocks.moduleError = new Error('simulated module load failure')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { checkApiRateLimit } = await import('@/lib/upstash-rate-limiter')

    await expect(checkApiRateLimit('api:user-1')).resolves.toEqual({ success: true })
    expect(consoleError).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(mocks.captureException).toHaveBeenCalledTimes(1))
  })
})

describe("checkPaidApiRateLimit", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    vi.useRealTimers()
    process.env.UPSTASH_REDIS_REST_URL = "https://example.invalid"
    process.env.UPSTASH_REDIS_REST_TOKEN = "test-token"
    mocks.limit.mockReset().mockResolvedValue({ success: true, reset: Date.now() + 60_000 })
    mocks.eval.mockReset().mockResolvedValue([1, 1])
    mocks.moduleError = null
  })

  afterEach(() => {
    vi.useRealTimers()
    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    delete process.env.AI_DAILY_RATE_LIMIT
    delete process.env.MAPBOX_DAILY_RATE_LIMIT
    delete process.env.IMAGE_PROCESS_DAILY_RATE_LIMIT
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it.each([
    ["ai", 10],
    ["mapbox", 60],
    // 1 件の報告の写真(元の写真 1 枚 + 加工画像 20 枚まで)を、続けて送り切れる数
    ["image-processing", 21],
  ] as const)("uses the %s minute limit", async (kind, perMinute) => {
    const { checkPaidApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await checkPaidApiRateLimit(kind, "user-1")

    expect(mocks.slidingWindow).toHaveBeenCalledWith(perMinute, "60 s")
    expect(mocks.limit).toHaveBeenCalledWith("user-1", { rate: 1 })
  })

  it.each(['0', 'bad', '-1', ''])('blocks disabled or invalid shared budgets before Redis (%j)', async raw => {
    for (const kind of ['AI', 'MAPBOX', 'IMAGE_GENERATION', 'IMAGE_PROCESSING']) {
      vi.stubEnv('GLOBAL_' + kind + '_MONTH_UNITS', raw)
    }
    const api = await import('@/lib/upstash-rate-limiter')
    const results = await Promise.all([
      api.checkApiRateLimit('mapbox-matrix:u'), api.checkApiRateLimit('mapbox-directions:u'),
      api.checkApiRateLimit('mapbox-tilequery:u'), api.checkPaidApiRateLimit('mapbox', 'u'),
      api.checkGeminiRateLimit('u'), api.checkHazardAnalysisUploadRateLimit('u'),
      api.checkReportAnalysisRateLimit('u'), api.reserveReportAnalysis('u'),
      api.checkPaidApiRateLimit('ai', 'u'), api.reserveModerationBudget(1),
      api.checkPaidApiRateLimit('image-processing', 'u'), api.checkImageGenerationRateLimit('u'),
      api.checkHunterAnalyzeRateLimit('u'), api.reserveHunterAnalysis('u', 3),
    ])
    expect(results.every(result => !result.success && Number(result.reset) > Date.now())).toBe(true)
    expect(mocks.limit).not.toHaveBeenCalled()
    expect(mocks.eval).not.toHaveBeenCalled()
    expect((await api.checkApiRateLimit('report-create:u')).success).toBe(true)
  })

  it('reserves shared windows with the user counter and honors a monthly rejection', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-04T01:00:00Z'))
    vi.stubEnv('GLOBAL_AI_DAY_UNITS', '100')
    vi.stubEnv('GLOBAL_AI_MONTH_UNITS', '500')
    try {
      mocks.eval.mockResolvedValueOnce([0, 3])
      const { checkPaidApiRateLimit } = await import('@/lib/upstash-rate-limiter')
      expect(await checkPaidApiRateLimit('ai', 'user-1', 2)).toEqual({
        success: false, reset: Date.parse('2026-09-30T15:00:00Z'),
      })
      expect(mocks.eval.mock.calls[0][1]).toEqual([
        'production:paid:daily:ai:2026-09-04:user-1',
        'production:shared:ai:DAY:2026-09-04', 'production:shared:ai:MONTH:2026-09',
      ])
      vi.stubEnv('GLOBAL_AI_DAY_UNITS', '0')
      expect((await checkPaidApiRateLimit('ai', 'user-2')).success).toBe(false)
      expect(mocks.eval).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  describe("the hunter's photo analysis", () => {
    const MIDNIGHT = Date.parse("2026-09-04T15:00:00Z") // 日本時間の 0 時
    beforeEach(() => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date("2026-09-04T01:00:00Z"))
    })
    afterEach(() => vi.unstubAllEnvs())

    it("checks the pace (10 a minute) without using up one of today's photos", async () => {
      const { checkHunterAnalyzeRateLimit } = await import("@/lib/upstash-rate-limiter")
      await expect(checkHunterAnalyzeRateLimit("user-1")).resolves.toEqual({ success: true })
      expect(mocks.slidingWindow).toHaveBeenCalledWith(10, "60 s")
      expect(mocks.limit).toHaveBeenCalledExactlyOnceWith("hunter-analyze:user-1")

      const soon = Date.now() + 30_000
      mocks.limit.mockResolvedValueOnce({ success: false, reset: soon })
      await expect(checkHunterAnalyzeRateLimit("user-1")).resolves.toEqual({ success: false, reset: soon })
      expect(mocks.eval).not.toHaveBeenCalled()
    })

    it("lets one person analyse 20 photos a day by default, and counts a photo as one however many AI calls it takes", async () => {
      vi.stubEnv("GLOBAL_AI_DAY_UNITS", "500")
      const { reserveHunterAnalysis } = await import("@/lib/upstash-rate-limiter")
      await expect(reserveHunterAnalysis("user-1", 3)).resolves.toEqual({ success: true })
      expect(mocks.eval.mock.calls[0].slice(1)).toEqual([
        ["production:paid:daily:hunter-analyze:2026-09-04:user-1", "production:shared:ai:DAY:2026-09-04"],
        ["3", "60", String(MIDNIGHT), "500", String(MIDNIGHT)],
      ])
    })

    it("starts a new count at midnight in Japan", async () => {
      vi.setSystemTime(new Date(MIDNIGHT))
      const { reserveHunterAnalysis } = await import("@/lib/upstash-rate-limiter")
      await reserveHunterAnalysis("user-1", 3)
      expect(mocks.eval.mock.calls[0].slice(1)).toEqual([
        ["production:paid:daily:hunter-analyze:2026-09-05:user-1"],
        ["3", "60", String(Date.parse("2026-09-05T15:00:00Z"))],
      ])
    })

    it("says that today's photos are used up only when that is what stopped it", async () => {
      vi.stubEnv("GLOBAL_AI_MINUTE_UNITS", "50")
      vi.stubEnv("GLOBAL_AI_DAY_UNITS", "500")
      vi.stubEnv("GLOBAL_AI_MONTH_UNITS", "5000")
      vi.spyOn(console, "error").mockImplementation(() => undefined)
      const { reserveHunterAnalysis } = await import("@/lib/upstash-rate-limiter")
      const stoppedBy = async (window: number) => {
        mocks.eval.mockResolvedValueOnce([0, window])
        return reserveHunterAnalysis("user-1", 3)
      }
      // 早く戻る順: 全体の 1 分 → 本人の 1 日 → 全体の 1 日 → 全体の 1 か月
      await expect(stoppedBy(1)).resolves.toEqual({ success: false, reset: Date.now() + 60_000 })
      await expect(stoppedBy(2)).resolves.toEqual({ success: false, reset: MIDNIGHT, daily: true })
      await expect(stoppedBy(3)).resolves.toEqual({ success: false, reset: MIDNIGHT })
      await expect(stoppedBy(4)).resolves.toEqual({ success: false, reset: Date.parse("2026-09-30T15:00:00Z") })
      expect(mocks.eval.mock.calls[0][1]).toEqual([
        expect.stringContaining("shared:ai:MINUTE"), expect.stringContaining("hunter-analyze:2026-09-04:user-1"),
        expect.stringContaining("shared:ai:DAY"), expect.stringContaining("shared:ai:MONTH"),
      ])
      // 数えられないときは止める(上限が外れたまま動かない)
      mocks.eval.mockRejectedValueOnce(new Error("down"))
      await expect(reserveHunterAnalysis("user-1", 3)).resolves.toEqual({ success: false, unavailable: true })
    })

    it.each([
      [undefined, "60", "300"],
      ["100", "300", "1500"],
      ["1", "3", "15"],
    ])("follows the setting %j, and gives the shared demo account five people's worth", async (setting, units, demoUnits) => {
      vi.stubEnv("HUNTER_ANALYZE_DAILY_RATE_LIMIT", setting)
      const { reserveHunterAnalysis } = await import("@/lib/upstash-rate-limiter")
      expect((await reserveHunterAnalysis("user-1", 3)).success).toBe(true)
      expect((await reserveHunterAnalysis("demo", 3, { demo: true })).success).toBe(true)
      expect(mocks.eval.mock.calls.map((call) => call[2][1])).toEqual([units, demoUnits])
    })

    it.each(["0", "", "20枚", "-5", "2.5"])("stops everyone, the demo too, when the setting is %j (0 or unreadable), and does not promise tomorrow", async (setting) => {
      vi.stubEnv("HUNTER_ANALYZE_DAILY_RATE_LIMIT", setting)
      const { reserveHunterAnalysis } = await import("@/lib/upstash-rate-limiter")
      await expect(reserveHunterAnalysis("user-1", 3)).resolves.toEqual({ success: false, reset: MIDNIGHT })
      await expect(reserveHunterAnalysis("demo", 3, { demo: true })).resolves.toEqual({ success: false, reset: MIDNIGHT })
      expect(mocks.eval).not.toHaveBeenCalled()
    })

    it("stops before asking Redis when the app-wide budget cannot cover one photo", async () => {
      vi.stubEnv("GLOBAL_AI_DAY_UNITS", "2")
      const { reserveHunterAnalysis } = await import("@/lib/upstash-rate-limiter")
      await expect(reserveHunterAnalysis("user-1", 3)).resolves.toEqual({ success: false, reset: MIDNIGHT })
      expect(mocks.eval).not.toHaveBeenCalled()
    })
  })

  it("caps the hunter's photo crops per user per day and per month by default, apart from posted photos", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-09-04T01:00:00Z"))
    vi.stubEnv("GLOBAL_IMAGE_PROCESSING_MONTH_UNITS", "3000")
    try {
      const { reserveHunterCrops } = await import("@/lib/upstash-rate-limiter")
      await expect(reserveHunterCrops(6, "u")).resolves.toEqual({ success: true })
      // 投稿写真の枠(shared:image-processing)は減らさない
      expect(mocks.eval.mock.calls[0].slice(1)).toEqual([
        ["production:paid:daily:hunter-crop:2026-09-04:u", "production:shared:hunter-crop:MONTH:2026-09"],
        ["6", "120", String(Date.parse("2026-09-04T15:00:00Z")), "2000", String(Date.parse("2026-09-30T15:00:00Z"))],
      ])

      mocks.eval.mockResolvedValueOnce([0, 1])
      expect((await reserveHunterCrops(6, "u")).success).toBe(false)

      vi.stubEnv("GLOBAL_HUNTER_CROP_MONTH_UNITS", "20000")
      await reserveHunterCrops(1, "u")
      expect(mocks.eval.mock.calls[2][2][3]).toBe("20000")
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it.each(["GLOBAL_HUNTER_CROP_MONTH_UNITS", "GLOBAL_IMAGE_PROCESSING_MONTH_UNITS"])("stops the hunter's photo crops when %s is 0", async (name) => {
    vi.stubEnv(name, "0")
    try {
      const { reserveHunterCrops } = await import("@/lib/upstash-rate-limiter")
      expect((await reserveHunterCrops(1, "u")).success).toBe(false)
      expect(mocks.eval).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it("charges weighted provider-call units to both windows", async () => {
    const { checkPaidApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await checkPaidApiRateLimit("mapbox", "user-1", 10)

    expect(mocks.limit).toHaveBeenCalledWith("user-1", { rate: 10 })
    expect(mocks.eval).toHaveBeenCalledWith(
      expect.any(String),
      [expect.stringMatching(/^production:paid:daily:mapbox:\d{4}-\d{2}-\d{2}:user-1$/)],
      ["10", "300", expect.stringMatching(/^\d+$/)],
    )
  })

  it("allows daily limits to be lowered but not raised", async () => {
    process.env.AI_DAILY_RATE_LIMIT = "7"
    process.env.MAPBOX_DAILY_RATE_LIMIT = "9999"
    const { checkPaidApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await checkPaidApiRateLimit("ai", "user-1")
    await checkPaidApiRateLimit("mapbox", "user-1")

    expect(mocks.eval).toHaveBeenNthCalledWith(
      1,
      expect.any(String),
      expect.any(Array),
      ["1", "7", expect.any(String)],
    )
    expect(mocks.eval).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.any(Array),
      ["1", "300", expect.any(String)],
    )
  })

  it("keys daily usage to the JST calendar day and resets at the next JST midnight", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-09-04T14:59:59.000Z"))
    const { checkPaidApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await checkPaidApiRateLimit("ai", "user-1")

    expect(mocks.eval).toHaveBeenCalledWith(
      expect.any(String),
      ["production:paid:daily:ai:2026-09-04:user-1"],
      ["1", "30", String(Date.parse("2026-09-04T15:00:00.000Z"))],
    )
  })

  it("returns the JST reset without incrementing when the daily cap is exceeded", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-09-04T01:00:00.000Z"))
    mocks.eval.mockResolvedValue([0, 30])
    const { checkPaidApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkPaidApiRateLimit("ai", "user-1")).resolves.toEqual({
      success: false,
      reset: Date.parse("2026-09-04T15:00:00.000Z"),
      daily: true,
    })
  })

  it("does not touch the daily counter when the minute window rejects", async () => {
    mocks.limit.mockResolvedValue({ success: false, reset: Date.now() + 60_000 })
    const { checkPaidApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkPaidApiRateLimit("ai", "user-1")).resolves.toMatchObject({ success: false })
    expect(mocks.eval).not.toHaveBeenCalled()
  })

  it('does not reset to the previous day when the minute check crosses midnight', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-09-04T14:59:59Z'))
    mocks.limit.mockImplementationOnce(async () => {
      vi.setSystemTime(new Date('2026-09-04T15:00:01Z'))
      return { success: true, reset: Date.now() + 60_000 }
    })
    const { checkPaidApiRateLimit } = await import('@/lib/upstash-rate-limiter')
    await checkPaidApiRateLimit('ai', 'user-1')
    expect(mocks.eval).toHaveBeenCalledWith(expect.any(String), ['production:paid:daily:ai:2026-09-05:user-1'],
      ['1', '30', String(Date.parse('2026-09-05T15:00:00Z'))])
  })

  it.each(['ai', 'mapbox', 'image-processing'] as const)('fails closed for %s in development without Upstash', async (kind) => {
    vi.stubEnv('NODE_ENV', 'development')
    delete process.env.UPSTASH_REDIS_REST_URL
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { checkPaidApiRateLimit } = await import('@/lib/upstash-rate-limiter')
    expect(await checkPaidApiRateLimit(kind, 'user-1')).toEqual({ success: false })
    expect(mocks.limit).not.toHaveBeenCalled()
    expect(mocks.eval).not.toHaveBeenCalled()
  })

  it('fails closed outside production when Upstash returns a timeout allowance', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.limit.mockResolvedValueOnce({ success: true, reset: 0, reason: 'timeout' } as never)
    const { checkPaidApiRateLimit } = await import('@/lib/upstash-rate-limiter')
    await expect(checkPaidApiRateLimit('mapbox', 'user-1')).resolves.toMatchObject({
      success: false,
      unavailable: true,
    })
    expect(mocks.eval).not.toHaveBeenCalled()
  })

  it('fails closed outside production when the daily counter fails', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    mocks.eval.mockRejectedValueOnce(new Error('Redis unavailable'))
    const { checkPaidApiRateLimit } = await import('@/lib/upstash-rate-limiter')
    await expect(checkPaidApiRateLimit('ai', 'user-1')).resolves.toMatchObject({
      success: false,
      unavailable: true,
    })
  })

  it('does not call Redis for a batch larger than the entire daily budget', async () => {
    process.env.MAPBOX_DAILY_RATE_LIMIT = '3'
    const { checkPaidApiRateLimit } = await import('@/lib/upstash-rate-limiter')
    expect(await checkPaidApiRateLimit('mapbox', 'user-1', 4)).toMatchObject({ success: false })
    expect(mocks.limit).not.toHaveBeenCalled()
    expect(mocks.eval).not.toHaveBeenCalled()
  })

  it('returns positive Retry-After even for expired reset times', async () => {
    const { rateLimitedResponse } = await import('@/lib/upstash-rate-limiter')
    expect(rateLimitedResponse(Date.now() - 1000).headers.get('Retry-After')).toBe('1')
  })

  it("rejects invalid cost values supplied by callers", async () => {
    const { checkPaidApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkPaidApiRateLimit("mapbox", "user-1", 0)).rejects.toThrow(RangeError)
    expect(mocks.limit).not.toHaveBeenCalled()
  })

  it("fails closed instead of throwing when the AI daily counter (EVAL) errors in production", async () => {
    vi.stubEnv("NODE_ENV", "production")
    mocks.eval.mockRejectedValueOnce(Object.assign(new Error("NOPERM this user has no permissions to run the 'eval' command"), { name: "UpstashError" }))
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { checkPaidApiRateLimit } = await import("@/lib/upstash-rate-limiter")

    await expect(checkPaidApiRateLimit("ai", "user-1")).resolves.toEqual({ success: false, unavailable: true })
    expect(consoleError.mock.calls.map(([line]) => String(line)).join("\n")).toContain("NOPERM")
    consoleError.mockRestore()
  })
})

describe("AI analysis of a report's photo", () => {
  const MIDNIGHT = Date.parse("2026-09-04T15:00:00Z") // 日本時間の 0 時
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    mocks.limit.mockReset().mockImplementation(async () => ({ success: true, reset: Date.now() + 1_000 }))
    mocks.eval.mockReset().mockImplementation(async () => [1, 0])
    mocks.prefixes.length = 0
    mocks.moduleError = null
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.invalid")
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token")
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-09-04T01:00:00Z"))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it("checks the pace (10 a minute) without using up the day's analyses or the app-wide budget", async () => {
    vi.stubEnv("GLOBAL_AI_DAY_UNITS", "500")
    const { checkReportAnalysisRateLimit } = await import("@/lib/upstash-rate-limiter")
    await expect(checkReportAnalysisRateLimit("user-1")).resolves.toEqual({ success: true })
    expect(mocks.slidingWindow).toHaveBeenCalledWith(10, "60 s")
    expect(mocks.limit).toHaveBeenCalledExactlyOnceWith("vlm-analyze:user-1")
    expect(mocks.eval).not.toHaveBeenCalled()
  })

  it("allows as many analyses a day as reports can be made (50), apart from the 30 that report moderation draws on", async () => {
    vi.stubEnv("GLOBAL_AI_DAY_UNITS", "500")
    const { reserveReportAnalysis } = await import("@/lib/upstash-rate-limiter")
    await expect(reserveReportAnalysis("user-1")).resolves.toEqual({ success: true })
    expect(mocks.eval.mock.calls[0].slice(1)).toEqual([
      ["production:paid:daily:report-analysis:2026-09-04:user-1", "production:shared:ai:DAY:2026-09-04"],
      ["1", "50", String(MIDNIGHT), "500", String(MIDNIGHT)],
    ])
  })

  it("counts reading the photo for the what-if pictures apart, so every report can still have its analysis", async () => {
    const { reserveReportAnalysis } = await import("@/lib/upstash-rate-limiter")
    await reserveReportAnalysis("user-1", "simulation")
    expect(mocks.eval.mock.calls[0].slice(1)).toEqual([
      ["production:paid:daily:report-simulation:2026-09-04:user-1"],
      ["1", "50", String(MIDNIGHT)],
    ])
  })

  it("can be lowered but not raised by a setting", async () => {
    const { reserveReportAnalysis } = await import("@/lib/upstash-rate-limiter")
    for (const setting of ["5", "500", "bad"]) {
      vi.stubEnv("REPORT_ANALYSIS_DAILY_RATE_LIMIT", setting)
      await reserveReportAnalysis("user-1")
    }
    expect(mocks.eval.mock.calls.map((call) => call[2][1])).toEqual(["5", "50", "50"])
  })

  it("says that the person's own day is used up only when that is what stopped it", async () => {
    vi.stubEnv("GLOBAL_AI_DAY_UNITS", "500")
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { reserveReportAnalysis } = await import("@/lib/upstash-rate-limiter")
    mocks.eval.mockResolvedValueOnce([0, 1]).mockResolvedValueOnce([0, 2]).mockRejectedValueOnce(new Error("down"))
    await expect(reserveReportAnalysis("user-1")).resolves.toEqual({ success: false, reset: MIDNIGHT, daily: true })
    await expect(reserveReportAnalysis("user-1")).resolves.toEqual({ success: false, reset: MIDNIGHT })
    await expect(reserveReportAnalysis("user-1")).resolves.toEqual({ success: false, unavailable: true })
  })
})

describe("the note that 80% of a budget has been used", () => {
  const down = new Error("down")
  // 早く戻る順: 全体の 1 分(1000) → 本人の 1 日(30) → 全体の 1 日(1000) → 全体の 1 か月(1000)。
  // 数える文が返すのは、届いた枠のうち、いちばん早く戻る 1 つ。残りは、足したあとの数を読み直して見つける
  it.each([
    ["one app-wide budget reaches it", 1, 3, [1, 1, 800, 1], "DAY"],
    ["it is passed in one step", 3, 3, [3, 3, 802, 3], "DAY"],
    ["two app-wide budgets reach it at once", 1, 3, [1, 1, 800, 800], "DAY,MONTH"],
    ["the person's own day reaches it at the same time", 1, 2, [1, 24, 800, 1], "user,DAY"],
    ["another budget had reached it before", 1, 3, [1, 1, 800, 900], "DAY"],
    ["only the person's own day reaches it", 1, 2, [1, 24, 1, 1], null],
    ["the totals cannot be read again", 1, 3, down, "DAY"],
    ["nothing reaches it", 1, 0, null, null],
  ])("when %s", async (_name, cost, first, totals, label) => {
    vi.resetModules()
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.invalid")
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token")
    for (const period of ["MINUTE", "DAY", "MONTH"]) vi.stubEnv(`GLOBAL_AI_${period}_UNITS`, "1000")
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-09-04T01:00:00Z"))
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    try {
      mocks.limit.mockReset().mockImplementation(async () => ({ success: true, reset: Date.now() + 1_000 }))
      mocks.eval.mockReset().mockResolvedValueOnce([1, 0, first])
      mocks.mget.mockReset().mockImplementation(async () => {
        if (totals instanceof Error) throw totals
        return totals ?? []
      })
      const { checkPaidApiRateLimit } = await import("@/lib/upstash-rate-limiter")
      await expect(checkPaidApiRateLimit("ai", "user-1", cost)).resolves.toEqual({ success: true })
      expect(warn.mock.calls).toEqual(label ? [["[budget] 80% reached", { kind: "ai", label }]] : [])
      // 届いた枠が無いとき(ほとんどの場合)は、読み直さない
      if (first) expect(mocks.mget).toHaveBeenCalledExactlyOnceWith(...mocks.eval.mock.calls[0][1])
      else expect(mocks.mget).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
      vi.unstubAllEnvs()
      warn.mockRestore()
    }
  })
})
