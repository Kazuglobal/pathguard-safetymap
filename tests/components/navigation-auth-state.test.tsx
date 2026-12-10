/**
 * ヘッダーのログイン状態表示(UIUX改装 項目17)と、タブレット幅の下部ナビ(768〜1023px 欠落の修正)。
 */
import { beforeAll, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"

import { Navigation } from "@/components/ui/navigation"
import { NavigationWrapper } from "@/components/ui/navigation-wrapper"

beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any
})

vi.mock("next/navigation", () => ({
  usePathname: () => "/routes",
}))

vi.mock("framer-motion", () => {
  const strip =
    (Tag: any) =>
    ({ children, layoutId, initial, animate, exit, transition, whileTap, whileHover, variants, custom, ...props }: any) =>
      <Tag {...props}>{children}</Tag>
  return {
    motion: { div: strip("div"), span: strip("span"), button: strip("button"), svg: strip("svg") },
    AnimatePresence: ({ children }: any) => <>{children}</>,
    useReducedMotion: () => false,
  }
})

vi.mock("@/components/notifications/notification-bell", () => ({
  NotificationBell: () => <div data-testid="notification-bell" />,
}))

vi.mock("@/components/report/report-bottom-sheet", () => ({
  ReportBottomSheet: ({ open }: { open: boolean }) => open ? <div role="dialog" /> : null,
}))

const user = { id: "u1", email: "taro.yamada@example.com" }

describe("Navigation のログイン状態表示", () => {
  it("確定前は「ログイン」「新規登録」を出さずプレースホルダを出す", () => {
    render(<Navigation user={null} authStatus="loading" onLogout={vi.fn()} />)

    expect(screen.getByTestId("auth-placeholder")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "ログイン" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "新規登録" })).not.toBeInTheDocument()
  })

  it("未ログインと確定したらログイン導線を出す", () => {
    render(<Navigation user={null} authStatus="unauthenticated" onLogout={vi.fn()} />)

    expect(screen.queryByTestId("auth-placeholder")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "ログイン" })).toBeInTheDocument()
  })

  it("表示名があれば表示名を出し、メールアドレスの一部は出さない", () => {
    render(<Navigation user={user} authStatus="authenticated" displayName="さくらママ" onLogout={vi.fn()} />)

    expect(screen.getByTestId("user-info")).toHaveTextContent("さくらママ")
    expect(screen.queryByText("taro.yamada")).not.toBeInTheDocument()
  })

  it("表示名が未設定なら名前を出さず「ログイン中」だけを出す", () => {
    render(<Navigation user={user} authStatus="authenticated" displayName={null} onLogout={vi.fn()} />)

    expect(screen.getByTestId("user-info")).toHaveTextContent("ログイン中")
    expect(screen.queryByText("taro.yamada")).not.toBeInTheDocument()
    expect(screen.queryByText("ユーザー")).not.toBeInTheDocument()
  })

  it("authStatus を省略したときは user の有無で決める(従来の呼び出し互換)", () => {
    render(<Navigation user={user} onLogout={vi.fn()} />)
    expect(screen.queryByTestId("auth-placeholder")).not.toBeInTheDocument()
    expect(screen.getByTestId("logout-button")).toBeInTheDocument()
  })
})

describe("NavigationWrapper の管理者向けリンク", () => {
  it("ログイン状態が確定しても開いていた報告シートを閉じない", () => {
    const admin = { ...user, app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "" }
    const fetchAdminStatus = vi.fn(() => new Promise<Response>(() => {}))
    vi.stubGlobal("fetch", fetchAdminStatus)
    const onLogout = vi.fn()

    try {
      const { rerender } = render(
        <NavigationWrapper user={null} authStatus="loading" onLogout={onLogout}>本文</NavigationWrapper>,
      )
      fireEvent.click(screen.getAllByRole("button", { name: /知らせる・さがす/ })[0])
      expect(screen.getByRole("dialog")).toBeInTheDocument()

      rerender(<NavigationWrapper user={admin} authStatus="authenticated" onLogout={onLogout}>本文</NavigationWrapper>)
      expect(screen.getByRole("dialog")).toBeInTheDocument()
      expect(screen.queryByRole("link", { name: /管理ダッシュボード/ })).not.toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("サーバーで確認したユーザーに管理メニューを表示し、ユーザーが変わったら隠す", async () => {
    const admin = { ...user, app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "" }
    const otherUser = { ...admin, id: "u2" }
    const fetchAdminStatus = vi.fn()
      .mockResolvedValueOnce(Response.json({ isAuthenticated: true, isAdmin: true }))
      .mockResolvedValueOnce(Response.json({ isAuthenticated: true, isAdmin: false }))
    vi.stubGlobal("fetch", fetchAdminStatus)

    try {
      const { rerender } = render(
        <NavigationWrapper user={admin} authStatus="authenticated" onLogout={vi.fn()}>本文</NavigationWrapper>,
      )
      expect(screen.queryByRole("link", { name: /管理ダッシュボード/ })).not.toBeInTheDocument()
      await screen.findByRole("link", { name: /管理ダッシュボード/ })

      rerender(
        <NavigationWrapper user={{ ...admin }} authStatus="authenticated" onLogout={vi.fn()}>本文</NavigationWrapper>,
      )
      expect(screen.getByRole("link", { name: /管理ダッシュボード/ })).toBeInTheDocument()
      expect(fetchAdminStatus).toHaveBeenCalledTimes(1)

      rerender(
        <NavigationWrapper user={otherUser} authStatus="authenticated" onLogout={vi.fn()}>本文</NavigationWrapper>,
      )
      expect(screen.queryByRole("link", { name: /管理ダッシュボード/ })).not.toBeInTheDocument()
      await waitFor(() => expect(fetchAdminStatus).toHaveBeenCalledTimes(2))
      expect(fetchAdminStatus).toHaveBeenCalledWith("/api/auth/admin-status", expect.objectContaining({ cache: "no-store" }))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("アカウント切替前の管理者確認が遅れて届いても表示しない", async () => {
    const admin = { ...user, app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "" }
    let resolveFirstRequest: (response: Response) => void = () => {}
    const firstRequest = new Promise<Response>(resolve => { resolveFirstRequest = resolve })
    const fetchAdminStatus = vi.fn()
      .mockReturnValueOnce(firstRequest)
      .mockResolvedValueOnce(Response.json({ isAuthenticated: true, isAdmin: false }))
    vi.stubGlobal("fetch", fetchAdminStatus)

    try {
      const { rerender } = render(
        <NavigationWrapper user={admin} authStatus="authenticated" onLogout={vi.fn()}>本文</NavigationWrapper>,
      )
      rerender(
        <NavigationWrapper user={{ ...admin, id: "u2" }} authStatus="authenticated" onLogout={vi.fn()}>本文</NavigationWrapper>,
      )
      await act(async () => {
        resolveFirstRequest(Response.json({ isAuthenticated: true, isAdmin: true }))
      })

      expect(fetchAdminStatus.mock.calls[0][1].signal.aborted).toBe(true)
      expect(screen.queryByRole("link", { name: /管理ダッシュボード/ })).not.toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe("Navigation の下部ナビ", () => {
  it("デスクトップナビが表示される md 幅から下部ナビを隠す", () => {
    const { container } = render(<Navigation user={user} authStatus="authenticated" onLogout={vi.fn()} />)
    const bottomNav = container.querySelector("nav.fixed.bottom-0")

    expect(bottomNav).not.toBeNull()
    expect(bottomNav).toHaveClass("md:hidden")
    expect(container.querySelector(".hidden.md\\:flex")).toBeInTheDocument()
  })
})
