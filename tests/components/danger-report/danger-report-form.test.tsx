import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

import DangerReportForm from "@/components/danger-report/danger-report-form"
import { allPrompts } from "@/lib/disaster-scenario-prompts"
import type { VlmAnalysisResult } from "@/lib/vlm-analysis"

const mockVlmResult: VlmAnalysisResult = {
  hazards: [
    {
      category: "traffic",
      severity: 4,
      description_ja: "車がスピードを出して通過します",
      description_en: "Cars pass through at high speed",
      child_specific_risk: "子どもの背丈だと運転手から見えにくい",
      recommendation: "白線の内側で待つよう声かけする",
    },
  ],
  overall_safety_score: 58,
  overall_risk_level: 3,
  child_perspective_summary: "車が急に見えて、子どもが判断しづらい場所です。",
  time_weather_risks: {},
  improvement_suggestions: {
    immediate_actions: ["白線の内側を歩く"],
  },
}

const mocks = vi.hoisted(() => ({
  supabase: { from: vi.fn(), rpc: vi.fn() } as any,
  toast: vi.fn(),
  fetchStats: vi.fn(),
  resetAccidentStats: vi.fn(),
  hookState: { enrichCallCount: 0 },
  accidentStats: { total_accidents: 3 } as any,
  startVlmAnalysis: vi.fn(async () => undefined),
  retryVlmAnalysis: vi.fn(async () => undefined),
  resetVlmAnalysis: vi.fn(),
  enrichReportWithAccidents: vi.fn(),
  vlmHookState: {
    status: "idle" as const | "analyzing" | "completed" | "failed",
    result: null as VlmAnalysisResult | null,
    error: null as string | null,
  },
}))

vi.mock("@/components/providers/supabase-provider", () => ({
  useSupabase: vi.fn(() => ({ supabase: mocks.supabase })),
}))

vi.mock("@/components/ui/use-toast", () => ({
  useToast: vi.fn(() => ({ toast: mocks.toast })),
}))

vi.mock("@/lib/image-utils", () => ({
  compressImage: vi.fn(async (file: File) => file),
  fileToBase64: vi.fn(async () => "data:image/png;base64,AAAA"),
}))

// 写真のぼかしの画面そのものは tests/components/media/photo-masker.test.tsx で確かめる。
// ここでは「ぼかした写真」として、選んだ写真の名前を変えて返す(フォームがぼかした写真だけを使うかを見るため)
const masking = vi.hoisted(() => ({
  requestMaskedPhoto: vi.fn(async (file: File) => ({
    file: new File([file], `masked-${file.name}`, { type: file.type }),
    faces: 0,
    manual: 0,
  })),
}))
vi.mock("@/components/media/use-masked-photo-picker", () => ({
  useMaskedPhotoPicker: () => ({ requestMaskedPhoto: masking.requestMaskedPhoto, photoMaskerDialog: null }),
}))

vi.mock("@/lib/disaster-scenario-prompts", async () => {
  const actual = await vi.importActual<typeof import("@/lib/disaster-scenario-prompts")>(
    "@/lib/disaster-scenario-prompts"
  )

  return {
    ...actual,
    allPrompts: [
      {
        id: "child-1",
        name: "避難ルート重ね地図",
        shortName: "子ども①",
        description: "test prompt",
        prompt: "test prompt",
        targetAudience: "children",
      },
    ],
  }
})

vi.mock("@/hooks/use-vlm-analysis", () => ({
  useVlmAnalysis: vi.fn(() => ({
    status: mocks.vlmHookState.status,
    result: mocks.vlmHookState.result,
    error: mocks.vlmHookState.error,
    startAnalysis: mocks.startVlmAnalysis,
    retry: mocks.retryVlmAnalysis,
    reset: mocks.resetVlmAnalysis,
  })),
}))

vi.mock("@/hooks/use-accident-stats", async () => {
  const ReactModule = await import("react")

  return {
    useAccidentStats: () => {
      const [status, setStatus] = ReactModule.useState<"idle" | "loading" | "loaded" | "error">("loaded")

      const enrichReport = ReactModule.useCallback(async () => {
        mocks.hookState.enrichCallCount += 1
        setStatus("loading")
        return new Promise(() => {}) as Promise<never>
      }, [])

      return {
        stats: mocks.accidentStats,
        status,
        error: null,
        isLoading: status === "loading",
        hasData: true,
        fetchStats: mocks.fetchStats,
        enrichReport,
        reset: mocks.resetAccidentStats,
      }
    },
  }
})

vi.mock("@/components/danger-report/accident-stats-panel", () => ({
  default: () => <div data-testid="accident-panel">accident-panel</div>,
  AccidentStatsPanel: () => <div data-testid="accident-panel">accident-panel</div>,
  AccidentStatsLoading: () => <div data-testid="accident-loading">accident-loading</div>,
}))

vi.mock("@/components/danger-report/vlm-analysis-panel", () => ({
  VlmAnalysisPanel: () => null,
}))

vi.mock("@/components/danger-report/image-preview-dialog", () => ({
  default: () => null,
}))

vi.mock("@/lib/traffic-accident-data", () => ({
  enrichReportWithAccidents: mocks.enrichReportWithAccidents,
}))

describe("DangerReportForm", () => {
  const originalCreateObjectUrl = URL.createObjectURL
  const originalRevokeObjectUrl = URL.revokeObjectURL

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.supabase.rpc.mockImplementation(async (name: string) => {
      if (name === "get_hazard_zones_at_point") {
        return {
          data: [{
            id: "zone-1",
            hazard_type: "flood",
            source_layer: "国土数値情報 A31",
            risk_level: 2,
            depth_min_m: 0.5,
            depth_max_m: 3,
            area_context: "residential-school-route",
          }],
          error: null,
        }
      }
      return { data: true, error: null }
    })
    mocks.hookState.enrichCallCount = 0
    mocks.accidentStats = { total_accidents: 3 }
    mocks.fetchStats.mockResolvedValue({ total_accidents: 3 })
    mocks.enrichReportWithAccidents.mockResolvedValue({ id: "report-123" })
    mocks.vlmHookState.status = "idle"
    mocks.vlmHookState.result = null
    mocks.vlmHookState.error = null
  })

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectUrl
    URL.revokeObjectURL = originalRevokeObjectUrl
    vi.unstubAllGlobals()
  })

  /** ウィザードを「おくる」ステップまで進める */
  const goToSendStep = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByTestId("wizard-next")) // きけん → しゃしん
    await user.click(screen.getByTestId("wizard-next")) // しゃしん → おくる
  }

  const uploadOriginalPhoto = async (
    user: ReturnType<typeof userEvent.setup>,
    container: HTMLElement,
  ) => {
    URL.createObjectURL = vi.fn(() => "blob:original") as typeof URL.createObjectURL
    await user.click(screen.getByTestId("wizard-next"))
    const originalInput = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement
    const pngFile = new File(
      [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      "school-route.png",
      { type: "image/png" },
    )
    await user.upload(originalInput, pngFile)
  }

  it("keeps accident stats panel stable after submit and bypasses hook enrich state", async () => {
    const onSubmit = vi.fn(async () => ({ reportId: "report-123", imageUrl: null }))
    const onCancel = vi.fn()
    const user = userEvent.setup()

    render(
      <DangerReportForm
        onSubmit={onSubmit}
        onCancel={onCancel}
        selectedLocation={[139.7004, 35.6595]}
      />
    )

    await waitFor(() => {
      expect(mocks.resetAccidentStats).toHaveBeenCalled()
      expect(mocks.fetchStats).toHaveBeenCalledWith({
        latitude: 35.6595,
        longitude: 139.7004,
      })
    })

    await goToSendStep(user)

    expect(screen.getByTestId("accident-panel")).toBeInTheDocument()
    expect(screen.queryByTestId("accident-loading")).not.toBeInTheDocument()

    await user.type(screen.getByRole("textbox", { name: "この場所の名前" }), "交差点の見通しが悪い")
    await user.click(screen.getByTestId("wizard-submit"))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1)
      expect(mocks.enrichReportWithAccidents).toHaveBeenCalledWith("report-123")
    })

    expect(mocks.hookState.enrichCallCount).toBe(0)
    expect(screen.queryByTestId("accident-loading")).not.toBeInTheDocument()
  })

  it.each([
    ["保存できなかった枚数と理由を、完了画面に出したままにする", { count: 2, reason: "写真の保存は、きょうの分を使い切りました。" }],
    ["全部保存できたら、何も出さない", null],
  ])("%s", async (_name, unsavedImages) => {
    const user = userEvent.setup()
    render(
      <DangerReportForm
        onSubmit={vi.fn(async () => ({ reportId: "report-1", imageUrl: "/api/media/private/a.webp", unsavedImages }))}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
      />
    )
    await goToSendStep(user)
    await user.type(screen.getByRole("textbox", { name: "この場所の名前" }), "角")
    await user.click(screen.getByTestId("wizard-submit"))
    expect(await screen.findByText("報告できたよ！")).toBeInTheDocument()
    // 知らせ(トースト)は、このあとの AI 分析の知らせで消えるので、画面のほうに残す
    expect(mocks.startVlmAnalysis).toHaveBeenCalled()

    const notice = screen.queryByTestId("unsaved-images")
    if (!unsavedImages) return expect(notice).not.toBeInTheDocument()
    expect(notice).toHaveTextContent("しゃしん 2まいは ほぞんできなかったみたい")
    expect(notice).toHaveTextContent("おくりなおさなくて だいじょうぶ")
    expect(notice).toHaveTextContent("写真の保存は、きょうの分を使い切りました。")
  })

  it("selected route context is shown and included in submit payload", async () => {
    const onSubmit = vi.fn(async () => ({ reportId: "report-456", imageUrl: null }))
    const user = userEvent.setup()

    render(
      <DangerReportForm
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
        selectedRouteId="route-1"
        selectedRouteName="さくらの通学路"
      />
    )

    expect(screen.getByTestId("route-report-context")).toHaveTextContent("さくらの通学路")

    await goToSendStep(user)
    await user.type(screen.getByRole("textbox", { name: "この場所の名前" }), "見通しの悪い角")
    await user.click(screen.getByTestId("wizard-submit"))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          route_context_id: "route-1",
          route_context_name: "さくらの通学路",
        })
      )
    })
  })

  it("renders a quick simulation summary before submit when analysis is ready", async () => {
    mocks.vlmHookState.status = "completed"
    mocks.vlmHookState.result = mockVlmResult
    const user = userEvent.setup()

    render(
      <DangerReportForm
        onSubmit={vi.fn(async () => ({ reportId: "report-789", imageUrl: null }))}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
      />
    )

    await user.click(screen.getByTestId("wizard-next")) // きけん → しゃしん

    expect(screen.getByText("シミュレーション要約")).toBeInTheDocument()
    expect(screen.getByText("危険要約")).toBeInTheDocument()
    expect(screen.getByText("回避行動")).toBeInTheDocument()
    expect(screen.queryByText("投稿前プレビュー")).not.toBeInTheDocument()
    expect(screen.getByText("車が急に見えて、子どもが判断しづらい場所です。")).toBeInTheDocument()
    expect(screen.getByText("白線の内側を歩く")).toBeInTheDocument()
  })

  it("選んだ写真は端末でぼかしてから使い、AI の確認にもぼかした写真だけを渡す(UIUX改装 項目57)", async () => {
    const user = userEvent.setup()
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ hazards: [] }), text: async () => "" })))
    const { compressImage } = await import("@/lib/image-utils")

    const { container, unmount } = render(
      <DangerReportForm
        onSubmit={vi.fn(async () => ({ reportId: "report-masked", imageUrl: null }))}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
      />
    )

    await user.click(screen.getByTestId("wizard-next"))
    expect(screen.getByTestId("photo-requirements")).toHaveTextContent("JPEG・PNG・WebP")
    const originalInput = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement
    const pngFile = new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "street.png", { type: "image/png" })
    await user.upload(originalInput, pngFile)
    await user.click(await screen.findByTestId("analyze-photo"))

    expect(masking.requestMaskedPhoto).toHaveBeenCalledWith(pngFile)
    await waitFor(() => expect(vi.mocked(compressImage)).toHaveBeenCalled())
    const sentToAi = vi.mocked(compressImage).mock.calls.map(([file]) => (file as File).name)
    expect(sentToAi.every((name) => name === "masked-street.png")).toBe(true)

    unmount()
  })

  it("ぼかすのをやめたら、写真は使わない", async () => {
    const user = userEvent.setup()
    masking.requestMaskedPhoto.mockResolvedValueOnce(null as never)
    const { container, unmount } = render(
      <DangerReportForm
        onSubmit={vi.fn(async () => ({ reportId: "report-cancel", imageUrl: null }))}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
      />
    )

    await user.click(screen.getByTestId("wizard-next"))
    const originalInput = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement
    await user.upload(originalInput, new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "street.png", { type: "image/png" }))

    await waitFor(() => expect(masking.requestMaskedPhoto).toHaveBeenCalled())
    expect(screen.queryByTestId("analyze-photo")).not.toBeInTheDocument()

    unmount()
  })

  it("HEIC の写真は理由つきで断る", async () => {
    const user = userEvent.setup()
    const { container, unmount } = render(
      <DangerReportForm
        onSubmit={vi.fn(async () => ({ reportId: "report-heic", imageUrl: null }))}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
      />
    )

    await user.click(screen.getByTestId("wizard-next"))
    const originalInput = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement
    const heic = new File([Uint8Array.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63])], "IMG_0001.HEIC", { type: "image/heic" })
    await user.upload(originalInput, heic, { applyAccept: false })

    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining("HEIC 形式の写真は") })))
    expect(masking.requestMaskedPhoto).not.toHaveBeenCalledWith(heic)

    unmount()
  })

  it("starts the hazard analysis request after the manual analysis button is clicked", async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ hazards: [] }),
      text: async () => "",
    }))
    vi.stubGlobal("fetch", fetchMock)

    const { container, unmount } = render(
      <DangerReportForm
        onSubmit={vi.fn(async () => ({ reportId: "report-analysis", imageUrl: null }))}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
      />
    )

    await user.click(screen.getByTestId("wizard-next"))
    const originalInput = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement
    const pngFile = new File(
      [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      "manual-analysis.png",
      { type: "image/png" }
    )
    await user.upload(originalInput, pngFile)
    await user.click(await screen.findByTestId("analyze-photo"))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/hazard-game/analyze",
        expect.objectContaining({ method: "POST" }),
      )
    })

    unmount()
  })

  it("creates an independent processed preview url when adding a batch image to the report", async () => {
    const user = userEvent.setup()
    const createObjectURL = vi
      .fn()
      .mockReturnValueOnce("blob:batch-result")
      .mockReturnValueOnce("blob:report-added")
    const revokeObjectURL = vi.fn()
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        images: [{ dataUrl: "data:image/png;base64,AAAA" }],
      }),
    }))

    vi.stubGlobal("fetch", fetchMock)
    vi.stubGlobal("confirm", vi.fn(() => true))
    URL.createObjectURL = createObjectURL as typeof URL.createObjectURL
    URL.revokeObjectURL = revokeObjectURL as typeof URL.revokeObjectURL

    const { container } = render(
      <DangerReportForm
        onSubmit={vi.fn(async () => ({ reportId: "report-999", imageUrl: null }))}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
      />
    )

    await user.click(screen.getByTestId("wizard-next")) // きけん → しゃしん
    await screen.findByText(/ばしょの しゃしんを とろう/)

    const originalInput = container.querySelectorAll('input[type="file"]')[0] as HTMLInputElement
    const pngFile = new File(
      [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      "school-route.png",
      { type: "image/png" }
    )
    await user.upload(originalInput, pngFile)


    await screen.findByTestId("analyze-photo")
    // くわしい設定(防災プロンプト・一括生成)を開く
    await user.click(screen.getByRole("button", { name: /くわしい設定/ }))
    await user.click(await screen.findByRole("button", { name: "全プロンプト一括生成（1件）" }))

    const batchThumbnail = await screen.findByAltText("避難ルート重ね地図")
    expect(batchThumbnail).toHaveAttribute("src", "blob:batch-result")
    const batchRequest = fetchMock.mock.calls.find(
      ([input]) => String(input) === "/api/gemini/generate-image",
    )
    const batchForm = batchRequest?.[1]?.body as FormData
    expect(batchForm.get("situation")).toBe("custom")
    expect(batchForm.get("promptId")).toBe("child-1")

    await user.click(batchThumbnail)

    const processedPreview = await screen.findByAltText("かこう画像 1")
    expect(processedPreview).toHaveAttribute("src", "blob:report-added")
    expect(createObjectURL).toHaveBeenCalledTimes(2)

    const deleteButtons = screen.getAllByRole("button", { name: "この画像を けす" })
    await user.click(deleteButtons.at(-1)!)

    await waitFor(() => {
      expect(screen.queryByAltText("かこう画像 1")).not.toBeInTheDocument()
    })
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:report-added")
    expect(screen.getByAltText("避難ルート重ね地図")).toHaveAttribute("src", "blob:batch-result")
  })

  it("keeps flood available before a server gate result and does not query zones in the browser", async () => {
    const user = userEvent.setup()
    const { container } = render(
      <DangerReportForm
        onSubmit={vi.fn(async () => ({ reportId: "report-outside", imageUrl: null }))}
        onCancel={vi.fn()}
        selectedLocation={[140.74, 40.82]}
      />,
    )

    await uploadOriginalPhoto(user, container)

    const floodButton = await screen.findByRole("button", { name: "冠水" })
    expect(floodButton).toBeEnabled()
    expect(floodButton).not.toHaveAttribute("title")
    expect(mocks.supabase.rpc).not.toHaveBeenCalled()
  })

  it("enables the accident-data situation when nearby accident statistics exist", async () => {
    const user = userEvent.setup()
    const { container } = render(
      <DangerReportForm
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
      />
    )

    await uploadOriginalPhoto(user, container)

    const accidentButton = await screen.findByRole("button", { name: "じこデータ" })
    expect(accidentButton).toBeEnabled()
    expect(accidentButton).not.toHaveAttribute("title")
  })

  it("sends only the accident situation and point context when regenerating", async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/gemini/generate-image") {
        return {
          ok: true,
          json: async () => ({ images: [] }),
        }
      }
      throw new Error(`unexpected request: ${String(input)}`)
    })
    vi.stubGlobal("fetch", fetchMock)

    const { container } = render(
      <DangerReportForm
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
      />
    )

    await uploadOriginalPhoto(user, container)
    await user.click(await screen.findByRole("button", { name: "じこデータ" }))
    await user.click(screen.getByRole("button", { name: "この「もしも」で つくる" }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/gemini/generate-image",
        expect.objectContaining({ method: "POST" }),
      )
    })
    const imageCall = fetchMock.mock.calls.find(([input]) => String(input) === "/api/gemini/generate-image")
    const formData = imageCall?.[1]?.body as FormData
    expect(formData.get("situation")).toBe("accident")
    expect(formData.get("longitude")).toBe("139.7004")
    expect(formData.get("latitude")).toBe("35.6595")
    expect(formData.get("prompt")).toContain("客観的な交通事故統計")
    expect([...formData.keys()]).not.toContain("accidentStats")
    expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/gemini/generate-prompts")).toBe(false)
  })

  describe("画像生成の 1 日の枚数", () => {
    const REASON = "画像の生成は、きょうの分を使い切りました。あしたになると、また使えます。"
    const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init)
    const refused = () => json({ error: REASON }, { status: 429, headers: { "Retry-After": "3600" } })
    const made = () => json({ images: [{ dataUrl: "data:image/png;base64,AAAA" }] })

    /**
     * 画像生成への答えを、頼まれた順に返す(足りなければ最後の答えを返しつづける)。
     * 頼まれた画像を、一括生成はプロンプトの id、ほかは「もしも」の種類で記録する。
     */
    const answerImages = (...answers: Array<() => Response | Promise<Response>>) => {
      const asked: string[] = []
      vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url === "/api/hazard-game/analyze") return json({ hazards: [] })
        if (url === "/api/gemini/generate-prompts") {
          return json({ prompts: { vizPrompt: "viz", simulationPrompts: { earthquake: "e", typhoon: "t", flood: "f", fire: "x" } } })
        }
        if (url === "/api/gemini/generate-image") {
          const form = init?.body as FormData
          asked.push(String(form.get("promptId") ?? form.get("situation")))
          const answer = answers[asked.length - 1] ?? answers[answers.length - 1]
          return new Promise<Response>((resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
            void Promise.resolve(answer()).then(resolve)
          })
        }
        throw new Error(`unexpected request: ${url}`)
      }))
      return asked
    }

    const choosePhoto = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
      const input = document.querySelectorAll('input[type="file"]')[0] as HTMLInputElement
      await user.upload(input, new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], name, { type: "image/png" }))
    }

    const openForm = async () => {
      const user = userEvent.setup()
      const { container } = render(<DangerReportForm onSubmit={vi.fn()} onCancel={vi.fn()} selectedLocation={[139.7004, 35.6595]} />)
      await uploadOriginalPhoto(user, container)
      return user
    }

    /** jsdom は画像の読み込みと canvas を持たないので、読めた・描けたことにする */
    const pretendToDraw = () => {
      vi.stubGlobal("Image", class {
        width = 40
        height = 30
        onload: (() => void) | null = null
        set src(_value: string) { queueMicrotask(() => this.onload?.()) }
      })
      const gradient = { addColorStop: () => undefined }
      const context = new Proxy({}, {
        get: (_target, name) => (String(name).startsWith("create") ? () => gradient : String(name) === "measureText" ? () => ({ width: 1 }) : () => undefined),
        set: () => true,
      })
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never)
      vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AAAA")
    }

    /** 一括生成が 1 枚ごとに空ける 2 秒を、待たずに onPause へ渡す */
    const takeOverPauses = (onPause: (resume: () => void) => void) => {
      const realSetTimeout = globalThis.setTimeout
      vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, ms?: number) => {
        if (ms !== 2000) return realSetTimeout(run, ms)
        onPause(run)
        return 0
      }) as never)
    }

    const batchButton = () => screen.getByRole("button", { name: /^(全プロンプト|のこりを)一括生成/ })
    const batchThumbnails = () => screen.queryAllByAltText(/^(避難ルート重ね地図|絵 \d+)$/)
    const batchToasts = () => mocks.toast.mock.calls.map(([toast]) => toast).filter((toast) => /一括生成/.test(toast.title))

    /** 一括生成の絵を count 種類にして、くわしい設定を開く */
    const openBatch = async (count: number) => {
      for (let n = 2; n <= count; n++) allPrompts.push({ ...allPrompts[0], id: `child-${n}`, name: `絵 ${n}` })
      const user = await openForm()
      await user.click(await screen.findByRole("button", { name: /くわしい設定/ }))
      await screen.findByRole("button", { name: `全プロンプト一括生成（${count}件）` })
      return user
    }

    afterEach(() => {
      vi.restoreAllMocks()
      allPrompts.length = 1
    })

    it("「AIで きけんを みつける」は、1 枚目で断られたら残りを頼まず、理由を伝える", async () => {
      pretendToDraw()
      const asked = answerImages(refused)
      const user = await openForm()
      await user.click(await screen.findByTestId("analyze-photo"))

      expect(await screen.findByText(new RegExp(REASON), {}, { timeout: 4000 })).toBeInTheDocument()
      expect(asked).toEqual(["viz"])
      // 端末の中で作った画像は見られるまま残り、ボタンはまた押せる
      expect(screen.getByAltText("かこう画像 1")).toBeInTheDocument()
      await waitFor(() => expect(screen.getByTestId("analyze-photo")).toBeEnabled())
    })

    it("「AIで きけんを みつける」の途中で断られたら、できた画像を残して止め、件数ではなく理由を伝える", async () => {
      pretendToDraw()
      const asked = answerImages(made, made, refused)
      const user = await openForm()
      await user.click(await screen.findByTestId("analyze-photo"))

      expect(await screen.findByText(new RegExp(REASON), {}, { timeout: 4000 })).toBeInTheDocument()
      // 2 枚ずつ頼むので、断られた組(earthquake と typhoon)で止まり、flood と fire は頼まない
      expect(asked).toEqual(["viz", "earthquake", "typhoon"])
      // 端末の中で作った 5 枚 + viz + earthquake
      expect(screen.getAllByAltText(/^かこう画像 \d+$/)).toHaveLength(7)
      await waitFor(() => expect(screen.getByTestId("analyze-photo")).toBeEnabled())
    })

    it("報告を送ったら、まだ頼んでいない画像は頼まない", async () => {
      pretendToDraw()
      let answerFirst: (response: Response) => void = () => undefined
      const asked = answerImages(() => new Promise<Response>((resolve) => { answerFirst = resolve }), made)
      const user = await openForm()
      await user.click(await screen.findByTestId("analyze-photo"))
      await waitFor(() => expect(asked).toEqual(["viz"]), { timeout: 4000 })

      await user.click(screen.getByTestId("wizard-next"))
      await user.type(screen.getByRole("textbox", { name: "この場所の名前" }), "角")
      await user.click(screen.getByTestId("wizard-submit"))
      expect(await screen.findByText("報告できたよ！")).toBeInTheDocument()

      answerFirst(made())
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(asked).toEqual(["viz"])
    })

    it("しらべている途中で写真を替えたら、ボタンを押すまで新しい写真を送らない", async () => {
      answerImages(made)
      const analyzed = () => vi.mocked(fetch).mock.calls.filter(([input]) => String(input) === "/api/hazard-game/analyze").length
      const user = await openForm()
      await user.click(await screen.findByTestId("analyze-photo"))
      await waitFor(() => expect(analyzed()).toBe(1))

      await user.click(screen.getByRole("button", { name: "しゃしんを けす" }))
      await choosePhoto(user, "another-road.png")
      expect(await screen.findByTestId("analyze-photo")).toBeEnabled()
      // 押してから送りはじめるまでの間(0.35 秒)より長く待つ
      await new Promise((resolve) => setTimeout(resolve, 500))
      expect(analyzed()).toBe(1)
    })

    it("写真を替えたら、前の写真の説明で「もしも」を作らない", async () => {
      pretendToDraw()
      const asked = answerImages(made)
      const described = () => vi.mocked(fetch).mock.calls.filter(([input]) => String(input) === "/api/gemini/generate-prompts").length
      const user = await openForm()
      await user.click(await screen.findByTestId("analyze-photo"))
      await waitFor(() => expect(asked).toHaveLength(5), { timeout: 4000 })
      await waitFor(() => expect(screen.getByTestId("analyze-photo")).toBeEnabled())
      expect(described()).toBe(1)

      await choosePhoto(user, "another-road.png")
      await user.click(screen.getByRole("button", { name: "この「もしも」で つくる" }))
      await waitFor(() => expect(asked).toHaveLength(6))
      // 新しい写真の説明を作り直してから、頼んでいる
      expect(described()).toBe(2)
    })

    it("「もしも」の作り直しは、番号や記号の付かない文で理由を伝え、次にできたら消す", async () => {
      answerImages(refused, made)
      const user = await openForm()
      await user.click(await screen.findByRole("button", { name: "じこデータ" }))
      await user.click(screen.getByRole("button", { name: "この「もしも」で つくる" }))
      expect(await screen.findByText(`うまく いかなかったみたい: ${REASON}`)).toBeInTheDocument()

      // 続けて押せない 1.5 秒が過ぎたことにする
      const realNow = Date.now
      vi.spyOn(Date, "now").mockImplementation(() => realNow() + 2000)
      const again = await screen.findByRole("button", { name: "この「もしも」で つくる" })
      await waitFor(() => expect(again).toBeEnabled())
      await user.click(again)
      expect(await screen.findByAltText("かこう画像 1")).toBeInTheDocument()
      expect(screen.queryByText(/うまく いかなかったみたい/)).not.toBeInTheDocument()
    })

    it("一括生成は、断られたら止めて理由を伝える。もう一度押すと、できた分を残して残りだけを頼む", async () => {
      takeOverPauses((resume) => resume())
      const asked = answerImages(made, refused)
      const user = await openBatch(3)
      await user.click(batchButton())
      await waitFor(() => expect(batchToasts()).toEqual([expect.objectContaining({ title: "一括生成を途中で止めました", description: REASON })]))
      expect(asked).toEqual(["child-1", "child-2"])
      expect(batchThumbnails()).toHaveLength(1)

      await user.click(await screen.findByRole("button", { name: "のこりを一括生成（2件）" }))
      await waitFor(() => expect(batchToasts()).toHaveLength(2))
      expect(asked).toEqual(["child-1", "child-2", "child-2"])
      expect(batchThumbnails()).toHaveLength(1)
    })

    it("一括生成の 1 枚を作っている最中に写真を替えても、失敗とは伝えず、すぐに新しい写真で作れる", async () => {
      const asked = answerImages(() => new Promise<Response>(() => undefined))
      const user = await openBatch(3)
      await user.click(batchButton())
      await waitFor(() => expect(asked).toEqual(["child-1"]))
      expect(screen.getByRole("button", { name: /^つくっているよ 1\/3/ })).toBeDisabled()

      await choosePhoto(user, "another-road.png")
      await waitFor(() => expect(batchButton()).toBeEnabled())
      expect(batchToasts()).toEqual([])
    })

    it.each([
      ["フォームを閉じたら", async () => cleanup()],
      ["写真を消したら", async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "しゃしんを けす" }))],
      ["報告を送ったら", async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(screen.getByTestId("wizard-next"))
        await user.type(screen.getByRole("textbox", { name: "この場所の名前" }), "角")
        await user.click(screen.getByTestId("wizard-submit"))
        await screen.findByText("報告できたよ！")
      }],
    ])("一括生成の途中で%s、残りを頼まない", async (_name, leave) => {
      const pauses: Array<() => void> = []
      takeOverPauses((resume) => { pauses.push(resume) })
      const asked = answerImages(made)
      const user = await openBatch(3)
      await user.click(batchButton())
      await waitFor(() => expect(pauses).toHaveLength(1))

      await leave(user)
      pauses[0]()
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(asked).toEqual(["child-1"])
      expect(batchToasts()).toEqual([])
    })
  })

  it("disables the accident-data situation when nearby accident statistics are empty", async () => {
    mocks.accidentStats = { total_accidents: 0 }
    const user = userEvent.setup()
    const { container } = render(
      <DangerReportForm
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        selectedLocation={[139.7004, 35.6595]}
      />
    )

    await uploadOriginalPhoto(user, container)

    const accidentButton = await screen.findByRole("button", { name: "じこデータ" })
    expect(accidentButton).toBeDisabled()
    expect(accidentButton).toHaveAttribute(
      "title",
      "この地点周辺の事故統計データはありません",
    )
  })
})
