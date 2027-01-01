import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ toast: vi.fn() }))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }))
vi.mock("@/components/media/use-masked-photo-picker", () => ({
  useMaskedPhotoPicker: () => ({ requestMaskedPhoto: vi.fn(), photoMaskerDialog: null }),
}))

import AdminReportsPage from "@/app/admin/reports/page"

const url = (name: string) => `/api/media/private/danger-reports/owner/r-1/${name}.webp`
const report = (overrides: Record<string, unknown> = {}) => ({
  id: "r-1", title: "見通しの悪い交差点", description: null, danger_type: "traffic", danger_level: 3, status: "pending",
  latitude: 35.68, longitude: 139.76, created_at: "2027-01-01T00:00:00.000Z", profiles: { display_name: "投稿した人" },
  ai_moderation_status: "escalated", ai_moderation_reason: null, ai_moderation_score: null, ai_moderation_checked_at: null,
  image_url: url("m-original"), image_masked: true, processed_image_url: null, processed_image_urls: [url("m-a")], owner_excluded: false, ...overrides,
})
const CHANGED = "一覧を開いたあとに、写真が変わりました"

describe("審査の一覧で、見ていない写真を公開しない", () => {
  let answers: Array<() => Response> = []
  let sent: Array<Record<string, unknown>> = []
  const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status })

  beforeEach(() => {
    vi.clearAllMocks()
    answers = []
    sent = []
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "PATCH") return json({ reports: [report(), report({ id: "r-2", title: "別の報告" })] })()
      sent.push(JSON.parse(String(init.body)))
      return answers.shift()!()
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  const open = async () => {
    const user = userEvent.setup()
    render(<AdminReportsPage />)
    await screen.findByText("見通しの悪い交差点")
    const card = () => screen.getAllByTestId("admin-report-card")[0]
    const choose = async (label: string) => {
      await user.click(within(card()).getByRole("button", { name: "見通しの悪い交差点の公開ステータス" }))
      await user.click(within(card()).getByRole("option", { name: label }))
    }
    return { card, choose }
  }

  it("状態を変えるとき、カードに出している写真を一緒に送る", async () => {
    answers = [json({ success: true })]
    const { card, choose } = await open()
    await choose("承認済")
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "ステータスを更新しました" })))
    expect(sent).toEqual([{ reportId: "r-1", newStatus: "approved", seenPhotos: [url("m-original"), url("m-a")] }])
    expect(within(card()).queryByText(new RegExp(CHANGED))).not.toBeInTheDocument()
  })

  it("見ていない写真で止められたら、そのカードだけを最新にして理由を出し、次はその写真も見たものとして送る", async () => {
    const latest = { ...report({ processed_image_urls: [url("m-a"), url("m-added")] }), profiles: undefined, owner_excluded: undefined }
    answers = [json({ error: `${CHANGED}。写真を確かめてから、もう一度選んでください。`, report: latest }, 409), json({ success: true })]
    const { card, choose } = await open()
    await choose("承認済")

    expect(await within(card()).findByText(new RegExp(CHANGED))).toBeInTheDocument()
    expect(within(card()).getByText("加工画像 2枚")).toBeInTheDocument()
    expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: "状態は変えていません", variant: "destructive" }))
    // 投稿した人の名前など、一覧だけが持っている情報は残す。ほかのカードはそのまま
    expect(within(card()).getByText("投稿した人")).toBeInTheDocument()
    expect(screen.getAllByTestId("admin-report-card")).toHaveLength(2)
    expect(within(screen.getAllByTestId("admin-report-card")[1]).queryByText(new RegExp(CHANGED))).not.toBeInTheDocument()

    await choose("承認済")
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]).toMatchObject({ seenPhotos: [url("m-original"), url("m-a"), url("m-added")] })
    await waitFor(() => expect(within(card()).queryByText(new RegExp(CHANGED))).not.toBeInTheDocument())
  })

  it("ほかの失敗は、これまでどおりエラーとして伝え、カードは変えない", async () => {
    answers = [json({ error: "更新できませんでした" }, 500)]
    const { card, choose } = await open()
    await choose("却下")
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "エラー", description: "更新できませんでした" })))
    expect(within(card()).getByText("加工画像 1枚")).toBeInTheDocument()
  })
})
