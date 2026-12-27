import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { MypageNotificationCard } from "@/app/mypage/mypage-notification-card"
import type { UsePushSubscriptionReturn } from "@/hooks/use-push-subscription"
import { mockRoutes } from "../../fixtures/routes"

function subscription(): UsePushSubscriptionReturn {
  return {
    state: "subscribed",
    preferences: { danger_reports: true, news: true, local_alerts: true, magazine: true },
    subscribe: vi.fn(), unsubscribe: vi.fn(), updatePreferences: vi.fn().mockResolvedValue(true),
  }
}

describe("マイページの通知条件", () => {
  it("端末の購読が不明なら再登録・解除の操作を出さない", () => {
    const push = { ...subscription(), state: "unavailable" as const, retryPreferences: vi.fn() }
    render(<MypageNotificationCard push={push} routes={mockRoutes} />)
    expect(screen.getByRole("button", { name: "通知設定を再読み込み" })).toBeEnabled()
    expect(screen.queryByRole("button", { name: /通知を(解除|オンに)する/ })).not.toBeInTheDocument()
  })

  it("既存条件を取得できない間は再読み込みと解除だけを表示する", async () => {
    const user = userEvent.setup()
    const push = { ...subscription(), retryPreferences: vi.fn() }
    render(<MypageNotificationCard push={push} routes={mockRoutes} />)
    expect(screen.getByRole("alert")).toHaveTextContent("読み込めませんでした")
    expect(screen.queryByRole("switch")).not.toBeInTheDocument()
    expect(screen.queryByText("近くの危険報告の通知条件")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "通知を解除する" })).toBeEnabled()
    await user.click(screen.getByRole("button", { name: "通知設定を再読み込み" }))
    expect(push.retryPreferences).toHaveBeenCalledOnce()
    expect(push.updatePreferences).not.toHaveBeenCalled()
  })

  it("週次初期値はオフ。近傍通知と別々に変更できる", async () => {
    const user = userEvent.setup()
    const push = subscription()
    render(<MypageNotificationCard push={push} routes={mockRoutes} />)
    const weekly = screen.getByRole("switch", { name: "地域の週次まとめ" })
    expect(weekly).not.toBeChecked()
    await user.click(weekly)
    expect(push.updatePreferences).toHaveBeenCalledWith({ weekly_digest: true })
    await user.click(screen.getByText("近くの危険報告の通知条件"))
    await user.click(screen.getByRole("checkbox", { name: mockRoutes[0].name }))
    await user.selectOptions(screen.getByRole("combobox"), "school")
    await user.click(screen.getByRole("checkbox", { name: "工事" }))
    await user.click(screen.getByRole("button", { name: "通知条件を保存" }))
    expect(push.updatePreferences).toHaveBeenCalledWith({ report_filter: {
      routeIds: [mockRoutes[0].id], period: "school", types: ["traffic", "crime", "suspicious", "disaster", "other"],
    } })
    expect(screen.getByText("通知条件を保存しました。")).toBeVisible()
  })

  it("サーバーに線のないルートを選べず、消えたルートを自動で全件に戻さない", async () => {
    const user = userEvent.setup()
    const push = subscription()
    push.preferences.report_filter = { routeIds: [mockRoutes[0].id], types: ["traffic"] }
    render(<MypageNotificationCard push={push} routes={[{ ...mockRoutes[0], notification_line_available: false }]} />)
    await user.click(screen.getByText("近くの危険報告の通知条件"))
    expect(screen.queryByRole("checkbox", { name: mockRoutes[0].name })).toBeNull()
    const save = screen.getByRole("button", { name: "通知条件を保存" })
    expect(save).toBeDisabled()
    await user.click(screen.getByRole("checkbox", { name: /すべての通学路/ }))
    expect(save).toBeEnabled()
    await user.click(screen.getByRole("checkbox", { name: "交通" }))
    expect(save).toBeDisabled()
    expect(push.updatePreferences).not.toHaveBeenCalled()
  })
})
