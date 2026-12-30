import { render } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ client: { auth: {} }, rememberAuthLinkResult: vi.fn() }))
vi.mock("@supabase/ssr", () => ({ createBrowserClient: () => mocks.client }))
vi.mock("@/lib/auth/auth-link", () => ({ rememberAuthLinkResult: mocks.rememberAuthLinkResult }))

import { SupabaseProvider } from "@/components/providers/supabase-provider"

afterEach(() => vi.unstubAllEnvs())

it("メールのリンクの結果を、クライアントを作ってすぐに見る(あとから見ると、URL が書き戻されていることがある)", () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co")
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon")
  const duringRender = vi.fn(() => mocks.rememberAuthLinkResult.mock.calls.length)
  function Page() {
    duringRender()
    return null
  }

  render(<SupabaseProvider><Page /></SupabaseProvider>)

  expect(mocks.rememberAuthLinkResult).toHaveBeenCalledWith(mocks.client)
  expect(duringRender.mock.results[0].value).toBeGreaterThan(0)
})
