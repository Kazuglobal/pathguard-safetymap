import { createProviderGuard } from "./provider-guard"
import { aiBinding } from "./ai-binding"
import { getSanitizedGeminiApiKey } from "./gemini-util"

type Operation = "generateContent" | "predict"
type Payload = Pick<RequestInit, "body" | "signal">

const guardedRequest = createProviderGuard('gemini', 16)

// Only Google publisher model calls can use the GCP binding. Never pass a
// model-provided URL (including a file URI) to this privileged fetcher.
export function geminiClient() {
  const binding = aiBinding("VERTEX_AI")
  const project = process.env.VERTEX_AI_PROJECT_ID?.trim()
  if (binding || project) {
    if (!binding || !project || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)) {
      throw new Error("Invalid Vertex AI configuration")
    }
  }
  const downloadKey = binding ? undefined : getSanitizedGeminiApiKey()
  const base = binding
    ? `https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models`
    : "https://generativelanguage.googleapis.com/v1beta/models"

  function request(model: string, { body, signal }: Payload, operation: Operation = "generateContent") {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(model)) throw new Error("Invalid Gemini model")
    const url = `${base}/${model}:${operation}`
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    if (downloadKey) headers["X-Goog-Api-Key"] = downloadKey
    // Workers supports manual on our compatibility date. Callers reject
    // non-2xx responses and must never forward credentials to a redirect.
    const init: RequestInit = { method: "POST", headers, body, signal, redirect: "manual" }
    return guardedRequest(() => binding ? binding.fetch(url, init) : fetch(url, init))
  }

  return { request, downloadKey }
}

export type GeminiClient = ReturnType<typeof geminiClient>
