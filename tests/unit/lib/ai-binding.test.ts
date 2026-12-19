// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest"
import { callClaudeVision, hasClaudeApiKey } from "@/lib/claude-vision"
import { openai } from "@/lib/openai"

const context = vi.hoisted(() => vi.fn())
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: context }))

afterEach(() => {
  context.mockReset()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it("uses Claude without a key and preserves the binding receiver", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "")
  const binding = {
    async fetch(url: string, init: RequestInit) {
      expect(this).toBe(binding)
      expect(url).toBe("https://api.anthropic.com/v1/messages")
      expect(new Headers(init.headers).get("x-api-key")).toBe("binding")
      return Response.json({ content: [{ type: "text", text: "ok" }] })
    },
  }
  context.mockReturnValue({ env: { CLAUDE: binding } })
  expect(hasClaudeApiKey()).toBe(true)
  await expect(callClaudeVision({ base64: "AQID", mediaType: "image/png", prompt: "test" })).resolves.toBe("ok")
})

it("routes OpenAI image calls through the current binding and never retries with a key", async () => {
  vi.stubEnv("OPENAI_API_KEY", "sk-test")
  const direct = vi.fn()
  vi.stubGlobal("fetch", direct)
  const bound = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe("https://api.openai.com/v1/images/generations")
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer binding")
    return Response.json({ error: { message: "denied" } }, { status: 401 })
  })
  context.mockReturnValue({ env: { OPENAI: { fetch: bound } } })
  await expect(openai().images.generate({ prompt: "test" })).rejects.toMatchObject({ status: 401 })
  expect(bound).toHaveBeenCalledOnce()
  expect(direct).not.toHaveBeenCalled()
  context.mockReturnValue({ env: {} })
  expect(openai().apiKey).toBe("sk-test")
})

it("rejects a broken binding even with a key configured", () => {
  vi.stubEnv("OPENAI_API_KEY", "sk-test")
  context.mockReturnValue({ env: { OPENAI: {} } })
  expect(openai).toThrow("Invalid Cloudflare AI binding")
})
