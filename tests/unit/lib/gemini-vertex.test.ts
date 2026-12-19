// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { geminiClient } from "@/lib/gemini-client"
import { callGeminiVision } from "@/lib/gemini-hazard"
import { generateImageWithGeminiWithModel } from "@/lib/gemini-image"

const context = vi.hoisted(() => vi.fn())
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: context }))

const base = "https://aiplatform.googleapis.com/v1/projects/example-project/locations/global/publishers/google/models/"
const direct = vi.fn()
const bound = vi.fn()
beforeEach(() => {
  vi.stubEnv("VERTEX_AI_PROJECT_ID", "example-project")
  vi.stubEnv("GEMINI_VISION_MODEL", "")
  vi.stubEnv("GOOGLE_API_KEY", "")
  vi.stubEnv("GEMINI_API_KEY", "")
  vi.stubGlobal("fetch", direct)
  context.mockReturnValue({ env: { VERTEX_AI: { fetch: bound } } })
})
afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it("analyzes images on Vertex without either key and replaces the retired model", async () => {
  bound.mockResolvedValue(Response.json({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }))
  await expect(callGeminiVision("A".repeat(60), "analyze")).resolves.toBe("ok")
  const [url, init] = bound.mock.calls[0]
  expect(url).toBe(base + "gemini-3.5-flash:generateContent")
  expect(init.headers).toEqual({ "Content-Type": "application/json" })
  expect(JSON.parse(init.body).contents[0].parts[0].inlineData.mimeType).toBe("image/jpeg")
  expect(direct).not.toHaveBeenCalled()
})

it("accepts inline Vertex images without requesting model-supplied file URLs", async () => {
  const data = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Z1sAAAAASUVORK5CYII="
  bound.mockResolvedValue(Response.json({ candidates: [{ content: { parts: [
    { fileData: { fileUri: "https://storage.googleapis.com/test/result", mimeType: "image/png" } },
    { inlineData: { data, mimeType: "image/png" } },
  ] } }] }))
  const result = await generateImageWithGeminiWithModel({ prompt: "test" })
  expect(result.images[0].dataUrl).toBe("data:image/png;base64," + data)
  expect(bound).toHaveBeenCalledOnce()
  expect(bound.mock.calls[0][0]).toBe(base + "gemini-nano-banana-3:generateContent")
  const { generationConfig } = JSON.parse(bound.mock.calls[0][1].body)
  expect(generationConfig).toEqual({
    responseModalities: ["IMAGE", "TEXT"],
    imageConfig: { imageSize: "1K" },
  })
  expect(direct).not.toHaveBeenCalled()
})

it("never retries a rejected Vertex call with a residual developer key", async () => {
  vi.stubEnv("GEMINI_API_KEY", "test")
  bound.mockResolvedValue(new Response(null, { status: 403 }))
  const client = geminiClient()
  expect(client.downloadKey).toBeUndefined()
  expect((await client.request("gemini-3.5-flash", {})).status).toBe(403)
  expect(bound.mock.calls[0][1].headers).toEqual({ "Content-Type": "application/json" })
  expect(direct).not.toHaveBeenCalled()
  expect(() => client.request("../other", {})).toThrow()
  context.mockReturnValue({ env: {} })
  expect(geminiClient).toThrow("Invalid Vertex AI configuration")
})

it("keeps unconfigured deployments on the Developer API with a header only", async () => {
  vi.stubEnv("VERTEX_AI_PROJECT_ID", "")
  vi.stubEnv("GEMINI_API_KEY", "test")
  context.mockReturnValue({ env: {} })
  direct.mockResolvedValueOnce(Response.json({}))
  await geminiClient().request("gemini-2.5-flash", {})
  expect(direct.mock.calls[0][0]).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent")
  expect(direct.mock.calls[0][1].headers["X-Goog-Api-Key"]).toBe("test")
})

it("uses Workers manual redirects and leaves a 302 as an unsuccessful response", async () => {
  bound.mockResolvedValue(Response.redirect("https://example.org/", 302))
  const response = await geminiClient().request("gemini-3.5-flash", {})
  expect(bound.mock.calls[0][1].redirect).toBe("manual")
  expect(response.ok).toBe(false)
  expect(response.status).toBe(302)
  expect(bound).toHaveBeenCalledOnce()
  expect(direct).not.toHaveBeenCalled()
})
