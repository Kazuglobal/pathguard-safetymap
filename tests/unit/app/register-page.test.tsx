import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { mockGetUser, mockRedirect } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockRedirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`)
  }),
}))

vi.mock("next/navigation", () => ({ redirect: mockRedirect }))
vi.mock("@/lib/supabase-server", () => ({ createServerClient: async () => ({ auth: { getUser: mockGetUser } }) }))
vi.mock("@/components/auth/register-form", () => ({
  default: ({ nextPath }: { nextPath?: string }) => <div data-testid="register-form" data-next={nextPath ?? ""} />,
}))

import RegisterPage from "@/app/register/page"
import { DEMO_ACCOUNT_EMAIL } from "@/lib/auth/demo-account"

const renderPage = async (params: { next?: string } = {}) => render(await RegisterPage({ searchParams: Promise.resolve(params) }))

describe("新規登録の画面", () => {
  beforeEach(() => vi.clearAllMocks())

  it("自分のアカウントでログイン済みなら、登録の画面は出さずに移す", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "u1", email: "mama@example.com" } }, error: null })

    await expect(renderPage()).rejects.toThrow("NEXT_REDIRECT:/map")
    await expect(renderPage({ next: "/safety-quest/hunter" })).rejects.toThrow("NEXT_REDIRECT:/safety-quest/hunter")
  })

  it("デモを試している人には、ログアウトしなくても登録の画面を出す(戻り先も引き継ぐ)", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "demo", email: DEMO_ACCOUNT_EMAIL } }, error: null })

    await renderPage({ next: "/safety-quest/hunter" })

    expect(mockRedirect).not.toHaveBeenCalled()
    expect(screen.getByRole("heading", { level: 1, name: "新規登録" })).toBeInTheDocument()
    expect(screen.getByTestId("register-form")).toHaveAttribute("data-next", "/safety-quest/hunter")
  })

  it.each([
    ["ログインしていない", { message: "Auth session missing!" }],
    ["通信エラーで確かめられない", { message: "fetch failed" }],
  ])("%s ときは登録の画面を出す", async (_name, error) => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error })

    await renderPage()

    expect(screen.getByTestId("register-form")).toBeInTheDocument()
  })
})
