import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/components/media/use-masked-photo-picker", () => ({
  useMaskedPhotoPicker: () => ({ requestMaskedPhoto: vi.fn(), photoMaskerDialog: null }),
}))

// 大きく見る画面は、本物で確かめる(ふだんのテストは tests/setup.ts の代わりの部品を使う)
vi.mock("@/components/ui/dialog", () => vi.importActual("@/components/ui/dialog"))

import { ReportModerationCard } from "@/components/admin/report-moderation-card"
import type { AdminModerationReport } from "@/lib/admin-report-moderation-queue"

const url = (name: string) => `/api/media/private/danger-reports/owner-1/report-1/${name}.webp`

function show(overrides: Partial<AdminModerationReport>) {
  const report: AdminModerationReport = {
    id: "report-1", title: "見通しの悪い交差点", description: null, danger_type: "traffic", danger_level: 3,
    status: "pending", latitude: 35.68, longitude: 139.76, created_at: "2026-10-29T00:00:00.000Z",
    profiles: null, ai_moderation_status: "needs_review", ai_moderation_reason: null, ai_moderation_score: null,
    ai_moderation_checked_at: null, image_url: url("m-original"), image_masked: true, ...overrides,
  }
  render(<ReportModerationCard report={report} updating={false} onStatusChange={vi.fn()} />)
}
const pictures = () => screen.getAllByRole("img").map((img) => [img.getAttribute("src"), img.getAttribute("alt")])

describe("審査カードの写真", () => {
  it("公開するとほかの人にも見える加工画像を、枚数と一緒に全部出す", () => {
    show({ processed_image_urls: [url("m-a"), url("m-b"), url("m-c")] })
    expect(screen.getByText("加工画像 3枚")).toBeInTheDocument()
    // ほかの人に見えるのは、公開中だけではない(lib/media/authorize.ts)
    expect(screen.getByText(/「承認済」「公開中」「解決済」のあいだは、ほかの人にも見えます/)).toBeInTheDocument()
    expect(pictures()).toEqual([
      [url("m-original"), "報告の写真"],
      [url("m-a"), "加工画像 1"],
      [url("m-b"), "加工画像 2"],
      [url("m-c"), "加工画像 3"],
    ])
  })

  it("前の作りの 1 枚だけの加工画像も出し、同じ画像は 2 回出さない", () => {
    show({ processed_image_url: url("m-old"), processed_image_urls: [url("m-new"), url("m-new")] })
    expect(screen.getByText("加工画像 2枚")).toBeInTheDocument()
    expect(pictures().slice(1)).toEqual([[url("m-old"), "加工画像 1"], [url("m-new"), "加工画像 2"]])
  })

  it("ぼかしていない加工画像には、ほかの人に出ないことを書く", () => {
    show({ processed_image_urls: [url("m-a"), url("before-masking")] })
    const items = within(screen.getByRole("list", { name: "加工画像" })).getAllByRole("listitem")
    expect(items[0]).not.toHaveTextContent("ほかの人には出ません")
    expect(items[1]).toHaveTextContent("ほかの人には出ません")
  })

  it("元の写真が無く加工画像だけのときは、そのことを書く", () => {
    show({ image_url: null, processed_image_urls: [url("m-a")] })
    expect(screen.getByText("元の写真はありません")).toBeInTheDocument()
    expect(pictures()).toEqual([[url("m-a"), "加工画像 1"]])
  })

  it("加工画像が無いときは、欄を出さない。写真が 1 枚も無いときは何も出さない", () => {
    show({ processed_image_urls: [] })
    expect(screen.queryByText(/加工画像/)).not.toBeInTheDocument()
    expect(pictures()).toHaveLength(1)
  })

  it("写真が 1 枚も無いときは、何も出さない", () => {
    show({ image_url: null, processed_image_url: null, processed_image_urls: [] })
    expect(screen.queryByTestId("admin-report-photo")).not.toBeInTheDocument()
    expect(screen.queryByText("元の写真はありません")).not.toBeInTheDocument()
  })

  it("押すと大きく出し、元の写真から最後の加工画像まで順に送れる", async () => {
    const user = userEvent.setup()
    show({ processed_image_urls: [url("m-a"), url("m-b")] })
    await user.click(screen.getByRole("button", { name: "加工画像 1を大きく見る" }))

    const dialog = await screen.findByRole("dialog")
    const shown = () => within(dialog).getByRole("img").getAttribute("src")
    expect(within(dialog).getByRole("heading", { name: "加工画像 1(2 / 3)" })).toBeInTheDocument()
    expect(shown()).toBe(url("m-a"))

    const before = within(dialog).getByRole("img")
    await user.click(within(dialog).getByRole("button", { name: "次の写真" }))
    expect(shown()).toBe(url("m-b"))
    // 前の写真の要素を使い回さない(使い回すと、読み終わるまで前の写真が残る)
    expect(before).not.toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "次の写真" })).toBeDisabled()

    await user.click(within(dialog).getByRole("button", { name: "前の写真" }))
    await user.click(within(dialog).getByRole("button", { name: "前の写真" }))
    expect(shown()).toBe(url("m-original"))
    expect(within(dialog).getByRole("heading", { name: "元の写真(1 / 3)" })).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "前の写真" })).toBeDisabled()

    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "加工画像 1を大きく見る" })).toHaveFocus()
  })
})
