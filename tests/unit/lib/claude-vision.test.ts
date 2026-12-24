// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ create: vi.fn(), options: vi.fn() }))
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: mocks.create }
    constructor(options: unknown) { mocks.options(options) }
  },
}))
import { callClaudeVision, CLAUDE_VISION_DEFAULT_MODEL, supportsClaudeEffort } from "@/lib/claude-vision"

const input = { base64: "test-image", mediaType: "image/png" as const, prompt: "Return JSON" }

describe("Claude vision JSON analysis", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key")
    vi.stubEnv("CLAUDE_VISION_MODEL", "")
    mocks.create.mockResolvedValue({ stop_reason: "end_turn", content: [{ type: "text", text: '{"hazards":[]}' }] })
  })
  afterEach(() => vi.unstubAllEnvs())

  it("uses Haiku 5.5 without spending the JSON budget on thinking or retrying beyond the route deadline", async () => {
    await expect(callClaudeVision(input)).resolves.toBe('{"hazards":[]}')
    expect(CLAUDE_VISION_DEFAULT_MODEL).toBe("claude-haiku-5-5")
    expect(mocks.options).toHaveBeenCalledWith(expect.objectContaining({ maxRetries: 0, timeout: 45_000 }))
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({
      model: "claude-haiku-5-5", max_tokens: 8192, thinking: { type: "disabled" },
    }))
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty("temperature")
  })

  it("honors the configured model and caller token budget", async () => {
    vi.stubEnv("CLAUDE_VISION_MODEL", " claude-haiku-5-5 ")
    await callClaudeVision({ ...input, maxTokens: 8000 })
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ model: "claude-haiku-5-5", max_tokens: 8000 }))
  })

  it("thinks as much as needed when the caller sets an effort", async () => {
    await callClaudeVision({ ...input, effort: "low" })
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ thinking: { type: "adaptive" }, output_config: { effort: "low" } }))
  })

  it("never sends effort to an older model set by CLAUDE_VISION_MODEL (it would be rejected with a 400)", async () => {
    vi.stubEnv("CLAUDE_VISION_MODEL", "claude-haiku-4-5")
    await callClaudeVision({ ...input, effort: "medium" })
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ thinking: { type: "disabled" } }))
    expect(mocks.create.mock.calls[0][0]).not.toHaveProperty("output_config")
    expect(["claude-haiku-5-5", "claude-opus-5-6", "claude-haiku-4-5", "other"].map(supportsClaudeEffort)).toEqual([true, true, false, false])
  })

  it("sends the photo first, then each zoomed image right after its label, then the prompt", async () => {
    await callClaudeVision({
      ...input,
      extraImages: [{ label: "2枚目: 候補1のまわりを拡大", dataUrl: "data:image/webp;base64,CROP" }, { label: "読めない画像", dataUrl: "x" }],
    })
    const { content } = mocks.create.mock.calls[0][0].messages[0]
    expect(content.map((c: any) => c.text ?? c.source.data)).toEqual(["1枚目: 写真全体", "test-image", "2枚目: 候補1のまわりを拡大", "CROP", "Return JSON"])
    expect(content[3].source.media_type).toBe("image/webp")
  })

  it("keeps the plain photo + prompt order when there is no extra image", async () => {
    await callClaudeVision(input)
    expect(mocks.create.mock.calls[0][0].messages[0].content.map((c: any) => c.type)).toEqual(["image", "text"])
  })

  it.each(["max_tokens", "refusal"])("rejects %s instead of treating incomplete output as analysis", async (reason) => {
    mocks.create.mockResolvedValue({ stop_reason: reason, content: [{ type: "text", text: "{}" }] })
    await expect(callClaudeVision(input)).rejects.toThrow()
  })
})
