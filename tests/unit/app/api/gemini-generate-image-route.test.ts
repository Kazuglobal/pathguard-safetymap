import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => {
  const mockGetUser = vi.fn()
  const mockGenerateImage = vi.fn()
  const mockGenerateImageWithOpenAI = vi.fn()
  const mockCalculateOpenAICost = vi.fn(() => 0.053)
  const mockLogApiUsage = vi.fn()
  const mockCalculateImageGenerationCost = vi.fn(() => 0.01)
  const mockCalculateCost = vi.fn(() => 0)
  const mockSetContext = vi.fn()
  const mockAddBreadcrumb = vi.fn()
  const mockReadFileWithSentryContext = vi.fn(async () => new ArrayBuffer(4))
  const mockVerifyOrRegenerate = vi.fn()
  const mockCheckImageRateLimit = vi.fn()
  const mockReserveImageGeneration = vi.fn()
  const mockGetHazardGateMode = vi.fn()
  const mockGetHazardGateMessage = vi.fn()
  const mockQueryAndLogHazardGate = vi.fn()
  const mockFetchNearbyAccidentStats = vi.fn()
  const mockBuildAccidentPromptContext = vi.fn()
  const mockGetPromptById = vi.fn()
  return {
    mockGetUser,
    mockGenerateImage,
    mockGenerateImageWithOpenAI,
    mockCalculateOpenAICost,
    mockLogApiUsage,
    mockCalculateImageGenerationCost,
    mockCalculateCost,
    mockSetContext,
    mockAddBreadcrumb,
    mockReadFileWithSentryContext,
    mockVerifyOrRegenerate,
    mockCheckImageRateLimit,
    mockReserveImageGeneration,
    mockGetHazardGateMode,
    mockGetHazardGateMessage,
    mockQueryAndLogHazardGate,
    mockFetchNearbyAccidentStats,
    mockBuildAccidentPromptContext,
    mockGetPromptById,
  }
})

vi.mock("@/lib/supabase-server", () => ({
  createServerClient: vi.fn(async () => ({
    auth: {
      getUser: mocks.mockGetUser,
    },
  })),
}))

vi.mock("@/lib/gemini-image", () => ({
  generateImageWithGeminiWithModel: mocks.mockGenerateImage,
  FORCED_GEMINI_IMAGE_MODEL: "gemini-nano-banana-3",
}))

vi.mock("@/lib/openai-image", () => ({
  generateImageWithOpenAIWithModel: mocks.mockGenerateImageWithOpenAI,
  FORCED_OPENAI_IMAGE_MODEL: "gpt-image-2",
}))

vi.mock("@/lib/api-usage-logger", () => ({
  logApiUsage: mocks.mockLogApiUsage,
}))

vi.mock("@/lib/api-cost-calculator", () => ({
  estimateImageGenerationCost: mocks.mockCalculateImageGenerationCost,
  calculateCost: mocks.mockCalculateCost,
  calculateOpenAIImageGenerationCost: mocks.mockCalculateOpenAICost,
}))

vi.mock("@/lib/upstash-rate-limiter", () => ({
  checkImageGenerationRateLimit: mocks.mockCheckImageRateLimit,
  reserveImageGeneration: mocks.mockReserveImageGeneration,
  rateLimitedResponse: (_reset?: number, message = "rate limited") =>
    Response.json({ error: message }, { status: 429 }),
}))

vi.mock("@/lib/hazard-zone-gate", () => ({
  getHazardGateMode: mocks.mockGetHazardGateMode,
  getHazardGateMessage: mocks.mockGetHazardGateMessage,
  parseHazardPoint: (longitude: unknown, latitude: unknown) => {
    const parsedLongitude = typeof longitude === "string" && longitude.trim()
      ? Number(longitude)
      : Number.NaN
    const parsedLatitude = typeof latitude === "string" && latitude.trim()
      ? Number(latitude)
      : Number.NaN
    return Number.isFinite(parsedLongitude) && Number.isFinite(parsedLatitude)
      ? { longitude: parsedLongitude, latitude: parsedLatitude }
      : null
  },
  queryAndLogHazardGateD1: mocks.mockQueryAndLogHazardGate,
}))

vi.mock("@/lib/traffic-accident/server", () => ({
  fetchNearbyAccidentStats: mocks.mockFetchNearbyAccidentStats,
}))

vi.mock("@/lib/accident-prompt-context", () => ({
  buildAccidentPromptContext: mocks.mockBuildAccidentPromptContext,
}))

vi.mock("@/lib/disaster-scenario-prompts", () => ({
  ACCIDENT_SITUATION_PROMPT: "server accident prompt",
  getPromptById: mocks.mockGetPromptById,
}))

vi.mock("@/lib/sentry-upload-context", () => ({
  readFileWithSentryContext: mocks.mockReadFileWithSentryContext,
}))

// 検証レイヤーは既定で素通し(実物の「画像なし」パスと同じ形状を返す)。
// ガード/是正サフィックスの合成順テストではケース内で実装を差し替える。
vi.mock("@/lib/disaster-image-verification", () => ({
  verifyOrRegenerateImages: mocks.mockVerifyOrRegenerate,
}))

vi.mock("@sentry/nextjs", () => ({
  setContext: mocks.mockSetContext,
  addBreadcrumb: mocks.mockAddBreadcrumb,
  captureException: vi.fn(),
}))

async function loadRoute() {
  vi.resetModules()
  return import("@/app/api/gemini/generate-image/route")
}

function buildMultipartRequest(generationMode: "standard" | "disaster") {
  const form = new FormData()
  form.append("prompt", "test prompt")
  form.append("generationMode", generationMode)
  return new Request("http://localhost/api/gemini/generate-image", {
    method: "POST",
    body: form,
  })
}

describe("app/api/gemini/generate-image route", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.mockGetUser.mockResolvedValue({
      data: { user: { id: "user-1" } },
      error: null,
    })
    mocks.mockCheckImageRateLimit.mockResolvedValue({ success: true })
    mocks.mockReserveImageGeneration.mockResolvedValue({ success: true })
    mocks.mockGetHazardGateMode.mockReturnValue("off")
    mocks.mockGetHazardGateMessage.mockImplementation(
      (verdict: { kind: string }) => `gate:${verdict.kind}`,
    )
    mocks.mockQueryAndLogHazardGate.mockResolvedValue({ kind: "outside" })
    mocks.mockFetchNearbyAccidentStats.mockResolvedValue(null)
    mocks.mockBuildAccidentPromptContext.mockReturnValue(null)
    mocks.mockGetPromptById.mockReturnValue(undefined)
    mocks.mockGenerateImage.mockImplementation(async ({ model }) => ({
      images: [],
      model,
    }))
    mocks.mockGenerateImageWithOpenAI.mockResolvedValue({
      images: [{ mimeType: "image/png", dataUrl: "data:image/png;base64,yyyy" }],
      model: "gpt-image-2",
      usage: { inputTokens: 100, inputImageTokens: 0, inputTextTokens: 100, outputTokens: 4000 },
    })
    mocks.mockVerifyOrRegenerate.mockImplementation(async ({ images }: { images: unknown[] }) => ({
      images,
      verificationRequestCount: 0,
    }))
  })

  describe("textInImage=true (日本語テキスト入り素材はGPT Image 2へ)", () => {
    const buildTextInImageRequest = () => {
      const form = new FormData()
      form.append("prompt", "「とまれ」と書いたポスター")
      form.append("textInImage", "true")
      return new Request("http://localhost/api/gemini/generate-image", {
        method: "POST",
        body: form,
      })
    }

    it("OpenAI(GPT Image 2)で生成し、Geminiは呼ばない", async () => {
      const { POST } = await loadRoute()
      const res = await POST(buildTextInImageRequest() as any)

      expect(res.status).toBe(200)
      expect(mocks.mockGenerateImageWithOpenAI).toHaveBeenCalledWith(
        expect.objectContaining({ prompt: "「とまれ」と書いたポスター" }),
      )
      expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
      const body = await (res as Response).json()
      expect(body.images).toHaveLength(1)
    })

    it("文字入り素材にはガードサフィックスを付与しない(文字を入れる用途のため)", async () => {
      const { SCENE_PRESERVATION_GUARD_SUFFIX } = await import("@/lib/disaster-image-prompt-fallbacks")
      const { POST } = await loadRoute()

      await POST(buildTextInImageRequest() as any)

      const prompt: string = mocks.mockGenerateImageWithOpenAI.mock.calls[0][0].prompt
      expect(prompt.includes(SCENE_PRESERVATION_GUARD_SUFFIX)).toBe(false)
    })

    it("災害画像向けの機械検証は実行しない", async () => {
      const { POST } = await loadRoute()
      await POST(buildTextInImageRequest() as any)
      expect(mocks.mockVerifyOrRegenerate).not.toHaveBeenCalled()
    })

    it("使用量ログは openai プロバイダ・トークン実測ベースのコストで記録する", async () => {
      const { POST } = await loadRoute()
      await POST(buildTextInImageRequest() as any)

      expect(mocks.mockCalculateOpenAICost).toHaveBeenCalledWith(
        "gpt-image-2",
        expect.objectContaining({ outputTokens: 4000 }),
      )
      expect(mocks.mockLogApiUsage).toHaveBeenCalledWith(
        expect.objectContaining({
          api_provider: "openai",
          api_endpoint: "generate-image",
          model_name: "gpt-image-2",
          estimated_cost_usd: 0.053,
          success: true,
        }),
      )
    })

    it("OpenAI失敗時は openai プロバイダで失敗ログを残し、5xxを返す", async () => {
      mocks.mockGenerateImageWithOpenAI.mockRejectedValueOnce(new Error("openai down"))
      const { POST } = await loadRoute()

      const res = await POST(buildTextInImageRequest() as any)

      expect(res.status).toBe(500)
      expect(mocks.mockLogApiUsage).toHaveBeenCalledWith(
        expect.objectContaining({
          api_provider: "openai",
          model_name: "gpt-image-2",
          success: false,
        }),
      )
    })

    it("textInImage=true でも浸水区域ゲート(enforce)の situation 必須チェックはバイパスされない", async () => {
      mocks.mockGetHazardGateMode.mockReturnValue("enforce")
      const { POST } = await loadRoute()

      const res = await POST(buildTextInImageRequest() as any)

      expect(res.status).toBe(400)
      expect(mocks.mockGenerateImageWithOpenAI).not.toHaveBeenCalled()
    })

    it("textInImage が無い従来リクエストは引き続き Gemini で生成する", async () => {
      const { POST } = await loadRoute()
      await POST(buildMultipartRequest("standard") as any)

      expect(mocks.mockGenerateImage).toHaveBeenCalled()
      expect(mocks.mockGenerateImageWithOpenAI).not.toHaveBeenCalled()
    })
  })

  it("APIキー未設定(サーバ設定不備)は 401 ではなく 503 を返し、生メッセージを漏らさない", async () => {
    mocks.mockGenerateImage.mockRejectedValueOnce(
      new Error("OPENAI_API_KEY environment variable is not set"),
    )
    const { POST } = await loadRoute()

    const res = await POST(buildMultipartRequest("standard") as any)

    expect(res.status).toBe(503)
    const body = await (res as Response).json()
    expect(body.error).not.toContain("OPENAI_API_KEY")
  })

  it("uses Nano Banana 3 for standard report photos", async () => {
    const { POST } = await loadRoute()
    const res = await POST(buildMultipartRequest("standard") as any)

    expect(res.status).toBe(200)
    expect(mocks.mockGenerateImage).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gemini-nano-banana-3" }),
    )
  })

  it("rate limits image generation per authenticated user", async () => {
    mocks.mockCheckImageRateLimit.mockResolvedValue({ success: false })
    const { POST } = await loadRoute()

    const res = await POST(buildMultipartRequest("standard") as any)

    expect(res.status).toBe(429)
    expect(mocks.mockCheckImageRateLimit).toHaveBeenCalledWith(
      "generate-image:user-1",
    )
    expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
  })

  describe("1 人 1 日の枚数", () => {
    const post = async (fields: Record<string, string>) => {
      const { POST } = await loadRoute()
      const form = new FormData()
      for (const [name, value] of Object.entries(fields)) form.append(name, value)
      return (await POST(new Request("http://localhost/api/gemini/generate-image", { method: "POST", body: form }) as any)) as Response
    }

    it("AI で作る直前に 1 枚と数える。入力の確認で断ったときは数えない", async () => {
      expect((await post({ prompt: " " })).status).toBe(400)
      expect((await post({ prompt: "x", situation: "accident" })).status).toBe(400)
      expect((await post({ prompt: "x", situation: "accident", longitude: "139.7", latitude: "35.6" })).status).toBe(422)
      mocks.mockGetHazardGateMode.mockReturnValue("enforce")
      expect((await post({ prompt: "x", situation: "flood", longitude: "139.7", latitude: "35.6" })).status).toBe(422)
      expect(mocks.mockReserveImageGeneration).not.toHaveBeenCalled()

      mocks.mockGetHazardGateMode.mockReturnValue("off")
      expect((await post({ prompt: "x" })).status).toBe(200)
      expect(mocks.mockReserveImageGeneration).toHaveBeenCalledExactlyOnceWith("user-1")
      expect((await post({ prompt: "x", textInImage: "true" })).status).toBe(200)
      expect(mocks.mockReserveImageGeneration).toHaveBeenCalledTimes(2)
    })

    it.each([
      ["きょうの分を使い切ったら、あした使えることを伝える", { success: false, reset: 1, daily: true }, /きょうの分を使い切りました。あした/],
      ["ほかの理由で止まったら、あしたとは言わない", { success: false, reset: 1 }, /rate limited/],
    ])("%s(どちらの作り方でも、作らない)", async (_name, quota, message) => {
      mocks.mockReserveImageGeneration.mockResolvedValue(quota)
      for (const fields of [{ prompt: "x" }, { prompt: "x", textInImage: "true" }]) {
        const res = await post(fields as unknown as Record<string, string>)
        expect(res.status).toBe(429)
        expect((await res.json()).error).toMatch(message)
      }
      expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
      expect(mocks.mockGenerateImageWithOpenAI).not.toHaveBeenCalled()
      expect(mocks.mockLogApiUsage).not.toHaveBeenCalled()
    })
  })

  it("evaluates and logs a flood request in log mode without blocking generation", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("log")
    const form = new FormData()
    form.append("prompt", "test prompt")
    form.append("generationMode", "standard")
    form.append("situation", "flood")
    form.append("longitude", "140.74")
    form.append("latitude", "40.82")
    const request = new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    })
    const { POST } = await loadRoute()

    const res = await POST(request as any)

    expect(res.status).toBe(200)
    expect(mocks.mockQueryAndLogHazardGate).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "user", id: "user-1" }),
      expect.objectContaining({ kind: "service" }),
      expect.objectContaining({
        route: "generate-image",
        mode: "log",
        point: { longitude: 140.74, latitude: 40.82 },
        hazardType: "flood",
        toleranceMeters: 0,
      }),
    )
    expect(mocks.mockGenerateImage).toHaveBeenCalled()
  })

  it("logs missing flood coordinates as unavailable without turning them into 0,0", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("log")
    const form = new FormData()
    form.append("prompt", "test prompt")
    form.append("generationMode", "standard")
    form.append("situation", "flood")
    const request = new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    })
    const { POST } = await loadRoute()

    const res = await POST(request as any)

    expect(res.status).toBe(200)
    expect(mocks.mockQueryAndLogHazardGate).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "user", id: "user-1" }),
      expect.objectContaining({ kind: "service" }),
      expect.objectContaining({ point: null, mode: "log" }),
    )
  })

  it("requires a valid situation in enforce mode", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    const { POST } = await loadRoute()

    const res = await POST(buildMultipartRequest("standard") as any)

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "situation is required" })
    expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
  })

  it("requires coordinates for a flood request in enforce mode", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    const form = new FormData()
    form.append("prompt", "flash flood simulation")
    form.append("generationMode", "standard")
    form.append("situation", "flood")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: "longitude and latitude are required for inundation simulation",
    })
    expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
  })

  it("rejects a flood request outside the mapped zone in enforce mode", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    mocks.mockQueryAndLogHazardGate.mockResolvedValue({ kind: "outside" })
    const form = new FormData()
    form.append("prompt", "flash flood simulation")
    form.append("generationMode", "standard")
    form.append("situation", "flood")
    form.append("longitude", "140.74")
    form.append("latitude", "40.82")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ error: "gate:outside", reason: "outside" })
    expect(mocks.mockQueryAndLogHazardGate).toHaveBeenCalled()
    expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
  })

  it("allows non-flood situations without coordinates in enforce mode", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    const form = new FormData()
    form.append("prompt", "earthquake aftermath")
    form.append("generationMode", "standard")
    form.append("situation", "earthquake")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(200)
    expect(mocks.mockQueryAndLogHazardGate).not.toHaveBeenCalled()
    expect(mocks.mockGenerateImage).toHaveBeenCalled()
  })

  it.each([
    "浸水を描く",
    "冠水を描く",
    "洪水 scene",
    "津波 warning",
    "flood scene",
    "tsunami",
    "inundation area",
    "Do not add people, render a flooded road",
    "Add an overlay title, render a flooded road",
    "人物は描かない、冠水した道路を描く",
  ])(
    "requires a point for disguised inundation prompt %s",
    async (prompt) => {
      mocks.mockGetHazardGateMode.mockReturnValue("enforce")
      const form = new FormData()
      form.append("prompt", prompt)
      form.append("generationMode", "standard")
      form.append("situation", "earthquake")
      const { POST } = await loadRoute()

      const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
        method: "POST",
        body: form,
      }) as any)

      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({
        error: "longitude and latitude are required for inundation simulation",
      })
      expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
    },
  )

  it("does not treat the everyday word 水たまり as an inundation bypass", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    const form = new FormData()
    form.append("prompt", "雨上がりの水たまりを示す")
    form.append("generationMode", "standard")
    form.append("situation", "earthquake")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(200)
    expect(mocks.mockGenerateImage).toHaveBeenCalled()
  })

  it("does not let custom bypass the flood gate", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    const form = new FormData()
    form.append("prompt", "Educational imaginary flood scene")
    form.append("situation", "custom")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: "a valid server-managed promptId is required for custom",
    })
    expect(mocks.mockQueryAndLogHazardGate).not.toHaveBeenCalled()
    expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
  })

  it("gates the server-owned custom prompt instead of trusting client text", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    mocks.mockGetPromptById.mockReturnValue({
      id: "managed-flood",
      prompt: "managed flood simulation",
      requiresFloodGate: true,
    })
    mocks.mockQueryAndLogHazardGate.mockResolvedValue({ kind: "outside" })
    const form = new FormData()
    form.append("prompt", "harmless client replacement")
    form.append("promptId", "managed-flood")
    form.append("situation", "custom")
    form.append("longitude", "140.74")
    form.append("latitude", "40.82")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ error: "gate:outside", reason: "outside" })
    expect(mocks.mockQueryAndLogHazardGate).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "user", id: "user-1" }),
      expect.objectContaining({ kind: "service" }),
      expect.objectContaining({ situation: "custom", hazardType: "flood" }),
    )
    expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
  })

  it.each([
    "typhoon scene. Do not show flood or tsunami damage.",
    "typhoon scene. No flood or tsunami damage.",
  ])("does not gate explicitly negated flood terms: %s", async (prompt) => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    const form = new FormData()
    form.append("prompt", prompt)
    form.append("situation", "typhoon")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(200)
    expect(mocks.mockQueryAndLogHazardGate).not.toHaveBeenCalled()
    expect(mocks.mockGenerateImage).toHaveBeenCalled()
  })

  it("does not gate hazard-label visualization text as an inundation scene", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    const form = new FormData()
    form.append("prompt", "Add a blue overlay and the label 冠水注意; do not add water.")
    form.append("situation", "viz")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(200)
    expect(mocks.mockQueryAndLogHazardGate).not.toHaveBeenCalled()
    expect(mocks.mockGenerateImage).toHaveBeenCalled()
  })

  it("uses managed metadata instead of negative custom prompt words", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    mocks.mockGetPromptById.mockReturnValue({
      id: "managed-safe",
      prompt: "Typhoon guidance. Do not show flood, tsunami, or inundation.",
      requiresFloodGate: false,
    })
    const form = new FormData()
    form.append("prompt", "untrusted replacement")
    form.append("promptId", "managed-safe")
    form.append("situation", "custom")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(200)
    expect(mocks.mockQueryAndLogHazardGate).not.toHaveBeenCalled()
    expect(mocks.mockGenerateImage.mock.calls[0][0].prompt).toContain(
      "Do not show flood, tsunami, or inundation",
    )
  })

  it("adds the official-zone truth constraint to an inside flood request", async () => {
    mocks.mockGetHazardGateMode.mockReturnValue("enforce")
    mocks.mockQueryAndLogHazardGate.mockResolvedValue({
      kind: "inside",
      zone: {
        zoneId: "zone-1",
        hazardType: "flood",
        sourceLayer: "A31",
        riskLevel: 2,
        depthMinMeters: 0.5,
        depthMaxMeters: 3,
        areaContext: "residential-school-route",
      },
    })
    const form = new FormData()
    form.append("prompt", "base flood prompt")
    form.append("generationMode", "standard")
    form.append("situation", "flood")
    form.append("longitude", "140.74")
    form.append("latitude", "40.82")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(200)
    const generatedPrompt = mocks.mockGenerateImage.mock.calls[0][0].prompt as string
    expect(generatedPrompt).toContain("base flood prompt")
    expect(generatedPrompt).toContain("official flood inundation zone")
    expect(generatedPrompt).toContain("15–20 cm")
    expect(generatedPrompt).toContain("Do not depict the official maximum depth")
  })

  it("requires coordinates for the accident situation", async () => {
    const form = new FormData()
    form.append("prompt", "accident visualization")
    form.append("situation", "accident")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "longitude and latitude are required for accident" })
    expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
  })

  it("rejects accident generation when objective statistics are unavailable", async () => {
    const form = new FormData()
    form.append("prompt", "accident visualization")
    form.append("situation", "accident")
    form.append("longitude", "140.74")
    form.append("latitude", "40.82")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({
      error: "この地点周辺の事故統計データはありません",
      reason: "no_accident_data",
    })
    expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
  })

  it("uses server accident context and ignores client-supplied statistics", async () => {
    const accidentStats = { total_accidents: 12 }
    mocks.mockFetchNearbyAccidentStats.mockResolvedValue(accidentStats)
    mocks.mockBuildAccidentPromptContext.mockReturnValue("objective accident context: 12")
    const form = new FormData()
    form.append("prompt", "fake client claim: 999 accidents")
    form.append("situation", "accident")
    form.append("longitude", "140.74")
    form.append("latitude", "40.82")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(200)
    expect(mocks.mockFetchNearbyAccidentStats).toHaveBeenCalledWith(
      { longitude: 140.74, latitude: 40.82 },
      { radiusMeters: 300, years: 5 },
    )
    const generatedPrompt = mocks.mockGenerateImage.mock.calls[0][0].prompt as string
    expect(generatedPrompt).toContain("objective accident context: 12")
    expect(generatedPrompt).not.toContain("999 accidents")
  })

  it.each(["", "   ", "null", " NULL "])("rejects unusable prompt %j", async (prompt) => {
    const form = new FormData()
    form.append("prompt", prompt)
    form.append("generationMode", "standard")
    form.append("situation", "viz")
    const { POST } = await loadRoute()

    const res = await POST(new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    }) as any)

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "prompt must not be empty or null" })
    expect(mocks.mockGenerateImage).not.toHaveBeenCalled()
  })

  it("logs usage under the gemini provider without stale token fields", async () => {
    const { POST } = await loadRoute()
    await POST(buildMultipartRequest("standard") as any)

    expect(mocks.mockLogApiUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        api_provider: "gemini",
        model_name: "gemini-nano-banana-3",
        success: true,
      }),
    )
    const loggedEntry = mocks.mockLogApiUsage.mock.calls[0][0]
    expect(loggedEntry.input_tokens).toBeUndefined()
    expect(loggedEntry.output_tokens).toBeUndefined()
  })

  it("uses Nano Banana 3 for disaster report photos", async () => {
    const { POST } = await loadRoute()
    const res = await POST(buildMultipartRequest("disaster") as any)

    expect(res.status).toBe(200)
    expect(mocks.mockGenerateImage).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gemini-nano-banana-3" }),
    )
  })

  it("clears route timeout when generation fails before timeout fires", async () => {
    const originalSetTimeout = globalThis.setTimeout
    let timerHandle: ReturnType<typeof setTimeout> | undefined
    const setTimeoutSpy = vi
      .spyOn(globalThis, "setTimeout")
      .mockImplementation(((handler: TimerHandler, timeout?: number, ...args: unknown[]) => {
        const id = originalSetTimeout(handler as any, timeout as any, ...(args as any[]))
        timerHandle = id
        return id
      }) as any)
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout")

    mocks.mockGenerateImage.mockRejectedValueOnce(new Error("upstream failure"))

    const { POST } = await loadRoute()
    const res = await POST(buildMultipartRequest("standard") as any)

    expect(res.status).toBe(500)
    expect(timerHandle).toBeDefined()
    expect(
      clearTimeoutSpy.mock.calls.some(([id]) => id === timerHandle),
    ).toBe(true)

    setTimeoutSpy.mockRestore()
    clearTimeoutSpy.mockRestore()
  })

  it("uses Nano Banana 3 for standalone image generation when generationMode is omitted", async () => {
    const { POST } = await loadRoute()
    const form = new FormData()
    form.append("prompt", "test prompt")
    const request = new Request("http://localhost/api/gemini/generate-image", {
      method: "POST",
      body: form,
    })
    const res = await POST(request as any)

    expect(res.status).toBe(200)
    expect(mocks.mockGenerateImage).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gemini-nano-banana-3" }),
    )
  })

  const buildImageRequest = (generationMode?: string) => {
    const file = { name: "input.png", type: "image/png", size: 4 }
    return {
      headers: new Headers({ "content-type": "multipart/form-data; boundary=test" }),
      formData: vi.fn(async () => ({
        get: (key: string) =>
          key === "prompt" ? "test prompt"
          : key === "image" ? file
          : key === "generationMode" ? generationMode ?? null
          : null,
      })),
    }
  }

  it("standard+画像+プロンプトのとき SCENE_PRESERVATION_GUARD_SUFFIX が末尾に付与される", async () => {
    const { SCENE_PRESERVATION_GUARD_SUFFIX } = await import("@/lib/disaster-image-prompt-fallbacks")
    const { POST } = await loadRoute()

    const res = await POST(buildImageRequest("standard") as any)

    expect(res.status).toBe(200)
    const prompt: string = mocks.mockGenerateImage.mock.calls[0][0].prompt
    expect(prompt.startsWith("test prompt")).toBe(true)
    expect(prompt.endsWith(SCENE_PRESERVATION_GUARD_SUFFIX)).toBe(true)
  })

  it("generationMode='disaster' にはガードを付与しない", async () => {
    const { POST } = await loadRoute()

    await POST(buildImageRequest("disaster") as any)

    expect(mocks.mockGenerateImage.mock.calls[0][0].prompt).toBe("test prompt")
  })

  it("generationMode 未指定(/tools/image-gen 互換)にはガードを付与しない", async () => {
    const { POST } = await loadRoute()

    await POST(buildImageRequest(undefined) as any)

    expect(mocks.mockGenerateImage.mock.calls[0][0].prompt).toBe("test prompt")
  })

  it("是正再生成時のプロンプトは『基底→ガード→是正サフィックス』の順序になる", async () => {
    const { SCENE_PRESERVATION_GUARD_SUFFIX } = await import("@/lib/disaster-image-prompt-fallbacks")
    mocks.mockGenerateImage.mockResolvedValue({
      images: [{ mimeType: "image/png", dataUrl: "data:image/png;base64,xxxx" }],
      model: "gemini-nano-banana-3",
    })
    mocks.mockVerifyOrRegenerate.mockImplementationOnce(
      async ({ regenerate }: { regenerate: (s: string) => Promise<unknown[]> }) => {
        const regenerated = await regenerate("[CORRECTIVE-SUFFIX]")
        return { images: regenerated, verificationRequestCount: 2 }
      },
    )
    const { POST } = await loadRoute()

    const res = await POST(buildImageRequest("standard") as any)

    expect(res.status).toBe(200)
    expect(mocks.mockGenerateImage).toHaveBeenCalledTimes(2)
    // 作り直しても、1 日の枚数は 1 枚と数える
    expect(mocks.mockReserveImageGeneration).toHaveBeenCalledTimes(1)
    const regenPrompt: string = mocks.mockGenerateImage.mock.calls[1][0].prompt
    const baseIdx = regenPrompt.indexOf("test prompt")
    const guardIdx = regenPrompt.indexOf(SCENE_PRESERVATION_GUARD_SUFFIX)
    const correctiveIdx = regenPrompt.indexOf("[CORRECTIVE-SUFFIX]")
    expect(baseIdx).toBe(0)
    expect(guardIdx).toBeGreaterThan(baseIdx)
    expect(correctiveIdx).toBeGreaterThan(guardIdx)
  })

  it("reads multipart image data through the Sentry context helper", async () => {
    const { POST } = await loadRoute()
    const file = {
      name: "input.png",
      type: "image/png",
      size: 4,
    }
    const request = {
      headers: new Headers({ "content-type": "multipart/form-data; boundary=test" }),
      formData: vi.fn(async () => ({
        get: (key: string) => key === "prompt" ? "test prompt" : key === "image" ? file : null,
      })),
    }

    const res = await POST(request as any)

    expect(res.status).toBe(200)
    expect(mocks.mockReadFileWithSentryContext).toHaveBeenCalledWith(
      expect.objectContaining({
        route: "/api/gemini/generate-image",
        fieldName: "image",
        file,
      }),
    )
  })
})
