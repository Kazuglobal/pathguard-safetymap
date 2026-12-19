import { getCloudflareContext } from "@opennextjs/cloudflare"

type AiBinding = { fetch: typeof globalThis.fetch }
type AiEnvironment = Partial<Record<"CLAUDE" | "OPENAI" | "VERTEX_AI", AiBinding>>

export function aiBinding(name: keyof AiEnvironment): AiBinding | undefined {
  let env: AiEnvironment
  try {
    env = getCloudflareContext().env as unknown as AiEnvironment
  } catch {
    // Local Next.js and tests can run without a Worker context.
    return undefined
  }
  const binding = env[name]
  if (binding !== undefined && typeof binding?.fetch !== "function") {
    throw new Error("Invalid Cloudflare AI binding")
  }
  return binding
}
