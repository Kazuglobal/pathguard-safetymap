import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), updateUser: vi.fn(), push: vi.fn() }))

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock("@supabase/ssr", () => ({
  createBrowserClient: () => ({ auth: { getSession: mocks.getSession, updateUser: mocks.updateUser } }),
}))

import ResetPasswordPage from "@/app/reset-password/page"
import { DEMO_ACCOUNT_EMAIL } from "@/lib/auth/demo-account"
import { LINK_EXPIRED_MESSAGE } from "@/lib/auth/error-messages"

const loggedInAs = (email: string | null) =>
  mocks.getSession.mockResolvedValue({ data: { session: email ? { user: { email } } : null }, error: null })

async function submitNewPassword() {
  const user = userEvent.setup()
  render(<ResetPasswordPage />)
  await user.type(screen.getByTestId("new-password"), "password1")
  await user.type(screen.getByTestId("confirm-password"), "password1")
  await user.click(screen.getByTestId("reset-password-submit"))
}

describe("新しいパスワードの設定", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.history.replaceState({}, "", "/reset-password")
    loggedInAs("mama@example.com")
    mocks.updateUser.mockResolvedValue({ data: {}, error: null })
  })

  it("メールのリンクから来た人は、リンクの処理が終わるのを待ってから、パスワードを変えられる", async () => {
    window.history.replaceState({}, "", "/reset-password?code=from-mail")
    // 本物は、本人を確かめられたら URL から code を消し、そのあとで getSession が返る(tests/unit/lib/auth-link.test.ts)
    mocks.getSession.mockImplementation(async () => {
      window.history.replaceState({}, "", "/reset-password")
      return { data: { session: { user: { email: "mama@example.com" } } }, error: null }
    })

    await submitNewPassword()

    expect(await screen.findByRole("heading", { name: "パスワードを変更しました" })).toBeInTheDocument()
    expect(mocks.updateUser).toHaveBeenCalledExactlyOnceWith({ password: "password1" })
  })

  it.each([
    ["共用のデモでログインしたまま開いた", DEMO_ACCOUNT_EMAIL, "/reset-password"],
    ["期限切れのリンクを開いた(クエリ)", "papa@example.com", "/reset-password?error=access_denied&error_code=otp_expired"],
    ["期限切れのリンクを開いた(# のあと)", "papa@example.com", "/reset-password#error=access_denied&error_code=otp_expired"],
    ["メールを送ったのとは別のブラウザでリンクを開いた(code が使われずに残る)", "papa@example.com", "/reset-password?code=unused"],
    ["使えない形のリンクを開いた(# のあとの access_token)", "papa@example.com", "/reset-password#access_token=a&refresh_token=b"],
  ])("%s ときは、いまログインしている人のパスワードを変えずに、メールの送りなおしを案内する", async (_name, email, url) => {
    window.history.replaceState({}, "", url)
    loggedInAs(email)

    await submitNewPassword()

    expect(await screen.findByRole("alert")).toHaveTextContent(LINK_EXPIRED_MESSAGE)
    expect(screen.getByRole("link", { name: "再設定のメールを送りなおす" })).toHaveAttribute("href", "/forgot-password")
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })

  it("ログインの情報が無いときも、メールの送りなおしを案内する", async () => {
    loggedInAs(null)
    mocks.updateUser.mockResolvedValue({ data: {}, error: { name: "AuthSessionMissingError", message: "Auth session missing!" } })

    await submitNewPassword()

    expect(await screen.findByRole("alert")).toHaveTextContent(LINK_EXPIRED_MESSAGE)
  })
})
