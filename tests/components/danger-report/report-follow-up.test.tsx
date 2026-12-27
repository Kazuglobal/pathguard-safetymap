import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { ReportFieldCheck } from "@/components/comments/report-field-check"
import { ReportNextSteps } from "@/components/danger-report/detail/report-next-steps"
import { FIELD_CHECKS, summarizeFieldChecks } from "@/lib/report-field-check"
import { findReportDetours } from "@/lib/geo/report-detours"
import { mockRoutes } from "../../fixtures/routes"

const report = {
  id: "point", title: "交差点", description: null, latitude: 35.69, longitude: 139.695,
  danger_type: "traffic", danger_level: 3,
}
const current = mockRoutes[0]
const other = { ...mockRoutes[1], child_id: current.child_id }

describe("報告の再確認", () => {
  it("依頼と確認日を分け、通常のコメントでは状態が変わらない", () => {
    const ongoing = { field_check: "ongoing" as const, created_at: "2026-12-14T22:00:00Z" }
    const request = { field_check: "request" as const, created_at: "2026-12-19T22:00:00Z" }
    const cleared = { field_check: "cleared" as const, created_at: "2026-12-20T22:00:00Z" }
    const text = { content: FIELD_CHECKS.cleared.content, created_at: "2026-12-22T00:00:00Z" }
    expect(summarizeFieldChecks([text])).toEqual({ status: "未確認", checkedOn: null, requestedOn: null })
    expect(summarizeFieldChecks([request, text, ongoing])).toEqual({ status: "継続", checkedOn: "2026/12/15", requestedOn: "2026/12/20" })
    expect(summarizeFieldChecks([cleared, request, ongoing])).toEqual({ status: "解消", checkedOn: "2026/12/21", requestedOn: null })
  })

  it("コメント本文と公開範囲を確認してから投稿する", async () => {
    const user = userEvent.setup()
    const addComment = vi.fn().mockResolvedValue(true)
    render(<ReportFieldCheck addComment={addComment} canPost resolved={false} isLoading={false} isSubmitting={false} error={null} comments={[]} />)
    expect(screen.getByRole("status")).toHaveTextContent("未確認")
    await user.click(screen.getByRole("button", { name: "解消" }))
    expect(screen.getByText(/コメントとして公開/)).toBeVisible()
    await user.click(screen.getByRole("button", { name: "やめる" }))
    await user.click(screen.getByRole("button", { name: "再確認を依頼" }))
    expect(addComment).not.toHaveBeenCalled()
    await user.click(screen.getByRole("button", { name: "この内容で投稿" }))
    expect(addComment).toHaveBeenCalledExactlyOnceWith(FIELD_CHECKS.request.content, "request")
  })
})

describe("危険箇所からの確認", () => {
  it("同じ区間で対象地点を避ける線に絞り、別の子どもや道すじ不明のものを除外する", () => {
    expect(findReportDetours(report, null, [other])).toEqual([])
    expect(findReportDetours(report, current, [
      current, { ...other, id: "near", route_geometry: current.route_geometry },
      { ...other, id: "missing", route_geometry: null }, { ...other, id: "far", start_lat: 36.2 },
      { ...other, id: "different-end", end_lng: 140.1 }, { ...other, id: "different-child", child_id: "other" },
      { ...other, id: "bad", route_geometry: { type: "LineString", coordinates: [] } }, other,
    ])).toEqual([other])
    expect(findReportDetours(report, current, [other], 1000)).toEqual([])
  })

  it("親子点検・写真なしゲーム・候補の地図表示につながる", async () => {
    const user = userEvent.setup()
    const onSelectRoute = vi.fn()
    render(<ReportNextSteps report={report} routes={[current, other]} selectedRoute={current} onSelectRoute={onSelectRoute} />)
    await user.click(screen.getByText("親子で点検する"))
    expect(screen.getByRole("link", { name: /点検シート/ })).toHaveAttribute("href", "/lp/school-route-safety#checklist")
    expect(screen.getByRole("link", { name: /写真なし/ })).toHaveAttribute("href", "/safety-quest/adventure")
    const item = screen.getAllByRole("checkbox")[0]
    await user.click(item)
    expect(item).toBeChecked()
    await user.click(screen.getByText("迂回候補を調べる"))
    await user.click(await screen.findByRole("button", { name: /地図で見る/ }))
    expect(onSelectRoute).toHaveBeenCalledExactlyOnceWith(other.id)
  })
})
