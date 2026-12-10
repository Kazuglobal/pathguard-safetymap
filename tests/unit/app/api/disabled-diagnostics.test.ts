import { describe, expect, it } from "vitest"
import { GET as debugEnv } from "@/app/api/debug-env/route"
import { GET as debugMapbox } from "@/app/api/debug/mapbox/route"
import { GET as testAuth } from "@/app/api/test-auth/route"
import { GET as testOpenAI } from "@/app/api/test-openai/route"

describe("retired diagnostic endpoints", () => {
  it.each([debugEnv, debugMapbox, testAuth, testOpenAI])(
    "returns only the generic not-found response",
    async (handler) => {
      const response = await handler()
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ error: "Not found" })
    },
  )
})
