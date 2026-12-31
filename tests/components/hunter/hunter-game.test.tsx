import { fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * HunterGame(オーケストレータ)の特性テスト。
 * 重い子コンポーネント(マスク/地図/写真キャンバス)はスタブに差し替え、
 * 画面遷移・fetch 契約・結果画面の導線(ミッション/ほかの あそびかた/採点失敗)を固定する。
 */

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  mutate: vi.fn(),
}))

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock("next/image", () => ({ default: (props: any) => <img {...props} /> }))
vi.mock("swr", () => ({ mutate: mocks.mutate }))

// next/dynamic: きろく画面(DangerMapScreen)とピン画面(LocationPinPicker)を同じスタブで受ける
vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicStub(props: any) {
      return (
        <div data-testid="dynamic-stub">
          <button type="button" onClick={() => props.onConfirm?.({ latitude: 33.59, longitude: 130.4 })}>
            pin-confirm
          </button>
          <button type="button" onClick={() => void props.onReplay?.("22222222-2222-4222-8222-222222222222")}>
            replay
          </button>
        </div>
      )
    },
}))

vi.mock("framer-motion", () => {
  const strip =
    (Tag: any) =>
    ({ children, layoutId, initial, animate, exit, transition, whileTap, whileHover, variants, custom, layout, ...props }: any) => (
      <Tag {...props}>{children}</Tag>
    )
  // 本物と同じく、同じタグには毎回同じ部品を返す。描画のたびに作り直すと画面全体が付け直され、
  // 見つけたボタンが押す直前に差し替わって、遅い PC でだけ押しても効かなくなる
  const parts = new Map<string, ReturnType<typeof strip>>()
  const partFor = (tag: string) => {
    const part = parts.get(tag) ?? strip(tag)
    parts.set(tag, part)
    return part
  }
  return {
    // どのタグ(motion.div/header/main/…)でも素通しの要素にする
    motion: new Proxy({}, { get: (_target, tag) => partFor(String(tag)) }),
    AnimatePresence: ({ children }: any) => <>{children}</>,
    useReducedMotion: () => true,
  }
})

vi.mock("@/components/safety-quest/hunter/onboarding", () => ({
  Onboarding: () => null,
  hasSeenOnboarding: () => true,
  markOnboardingSeen: vi.fn(),
}))
vi.mock("@/components/safety-quest/hunter/mask-confirm", () => ({
  MaskConfirm: (props: any) => (
    <button type="button" onClick={() => props.onConfirm("data:image/webp;base64,masked", 1)}>
      mask-confirm
    </button>
  ),
}))
vi.mock("@/components/safety-quest/hunter/explore-canvas", () => ({
  ExploreCanvas: (props: any) => (
    <button type="button" onClick={() => props.onTap({ x: 0.45, y: 0.55 })}>
      canvas-tap
    </button>
  ),
}))
vi.mock("@/components/safety-quest/hunter/safe-hunt-canvas", () => ({ SafeHuntCanvas: () => <div>safe-hunt</div> }))
vi.mock("@/components/safety-quest/hunter/quiz-panel", () => ({ HunterQuizPanel: () => <div>quiz-panel</div> }))
vi.mock("@/components/safety-quest/hunter/care-card", () => ({ CareCard: () => null }))

import { HunterGame } from "@/components/safety-quest/hunter/hunter-game"
import { GUIDE_COPY_BY_REASON } from "@/lib/hunter/fallback-hazards"
import { SESSION_FAILURE_COPY } from "@/lib/hunter/session-client"

const hazard = {
  id: "sess-1-0",
  type: "見通しの悪い角",
  region: { x: 0.3, y: 0.3, w: 0.3, h: 0.3 },
  severity: "high",
  kidExplanation: "みぎの かどが 見えないよ",
  safeAction: "とまって みぎを 見よう",
  confidence: 0.9,
  kind: "blind_corner",
  accidentLink: null,
}

const analyzeBody = {
  sessionId: "sess-1",
  mode: "explore",
  hazards: [hazard],
  quiz: [],
  safePoints: [{ id: "sp-0", type: "ガードレール", region: { x: 0.1, y: 0.6, w: 0.2, h: 0.1 }, whyGood: "まもってくれる" }],
  accident: null,
  usedFallback: false,
  fallbackReason: null,
  noHazardFollow: null,
}

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response
}

function installFetch(sessionResponse: Response) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes("/api/hunter/analyze")) return jsonResponse(200, analyzeBody)
    if (url.includes("/api/hunter/session")) return sessionResponse
    return jsonResponse(404, { error: "unexpected" })
  })
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

/** home → select → mask → pin → consent → analyzing まで進める。 */
async function sendPhoto() {
  fireEvent.click(screen.getByRole("button", { name: /ぼうけんスタート/ }))
  const input = screen.getByLabelText("カメラで とる")
  fireEvent.change(input, { target: { files: [new File(["x"], "road.jpg", { type: "image/jpeg" })] } })
  fireEvent.click(await screen.findByText("mask-confirm"))
  fireEvent.click(await screen.findByText("pin-confirm"))
  fireEvent.click(await screen.findByRole("button", { name: /OK！はじめる/ }))
}

/** 写真を送ったあと、mode → explore(当たり → 理由を答えて全発見) まで進める。 */
async function playThroughToExplore() {
  await sendPhoto()
  fireEvent.click(await screen.findByText("たんけんモード"))
  fireEvent.click(await screen.findByText("canvas-tap"))
  // 場所が当たったら「どうして あぶない？」→ 答えるまで終われない
  const dialog = await screen.findByRole("dialog", { name: /どうして あぶないかな/ })
  expect(screen.getByText("りゆうを えらんでね").closest("button")).toBeDisabled()
  fireEvent.click(within(dialog).getByRole("button", { name: "角の むこうが 見えない から" }))
  await screen.findByText("ぜんぶ みつけた！こたえあわせへ")
}

describe("HunterGame — 危険が 1 つも出なかったとき", () => {
  it.each([
    ["ai_error", GUIDE_COPY_BY_REASON.ai_error],
    ["unusable", GUIDE_COPY_BY_REASON.unusable],
    ["empty", GUIDE_COPY_BY_REASON.empty],
  ])("%s の理由をそのまま伝え、「危険は なかった」と読める文を出さない", async (fallbackReason, copy) => {
    vi.clearAllMocks()
    window.localStorage.clear()
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, {
      ...analyzeBody, mode: "guide", hazards: [], safePoints: [], usedFallback: true, fallbackReason, noHazardFollow: copy,
      quiz: [{ id: "g", kind: "choice", theme: null, question: "?", choices: [{ id: "c0", label: "あ" }], correctChoiceId: "c0", explanation: "" }],
    })))
    render(<HunterGame />)
    await sendPhoto()
    expect(await screen.findByText(copy)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/見つからなかったよ|すくないみたい|なかったので/)
    expect(screen.queryByText("たんけんモード")).not.toBeInTheDocument()
  })
})

describe("HunterGame — きょうの写真の分を使い切ったとき", () => {
  it("また あした と伝える(写真を送る前の画面に残り、まちがった結果は出さない)", async () => {
    vi.clearAllMocks()
    window.localStorage.clear()
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(429, { error: "しゃしんを しらべるのは、きょうは ここまで。つづきは また あした！" })))
    render(<HunterGame />)
    await sendPhoto()
    expect(await screen.findByRole("alert")).toHaveTextContent("しゃしんを しらべるのは、きょうは ここまで。つづきは また あした！")
    expect(screen.getByRole("button", { name: /OK！はじめる/ })).toBeEnabled()
    expect(screen.queryByText("たんけんモード")).not.toBeInTheDocument()
  })
})

describe("HunterGame — 結果画面の導線と採点契約", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
  })

  it("sends the session with sessionId/taps, shows missions without +pt, and can return to other modes", async () => {
    const fetchMock = installFetch(
      jsonResponse(200, {
        mode: "explore", score: 150, matches: 1, total: 1, comboMax: 1,
        pointsAwarded: 5, persistError: false,
        missionsCompleted: [{ title: "はじめての たんけん", rewardPoints: 50 }],
      }),
    )
    render(<HunterGame />)
    await playThroughToExplore()

    // 遊んだあとは まず こたえあわせ(写真の上で危険を見せる)→ けっかへ
    fireEvent.click(screen.getByText("ぜんぶ みつけた！こたえあわせへ"))
    expect(await screen.findByRole("group", { name: "こたえあわせの しゃしん" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "1ばん 見通しの悪い角（わかった）" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "けっかを みる" }))

    expect(await screen.findByText("ミッション たっせい！")).toBeInTheDocument()
    // たまるポイントは画面に出さない(付与はサーバで続いている)
    expect(screen.queryByText(/[0-9]pt/)).not.toBeInTheDocument()
    expect(screen.queryByText("たまった ポイント")).not.toBeInTheDocument()
    expect(screen.getByText("はじめての たんけん")).toBeInTheDocument()
    expect(mocks.mutate).toHaveBeenCalledWith("user_points")
    expect(mocks.mutate).toHaveBeenCalledWith("missions")

    const sessionCall = fetchMock.mock.calls.find((call) => String(call[0]).includes("/api/hunter/session"))
    expect(sessionCall).toBeTruthy()
    const body = JSON.parse(String((sessionCall![1] as RequestInit).body))
    // 理由つきのタップと採点ルールの版を送る(サーバは同じ規則で数え直す)
    expect(body).toMatchObject({
      mode: "explore",
      sessionId: "sess-1",
      rules: 2,
      taps: [{ x: 0.45, y: 0.55, reason: "blind_corner" }],
    })
    expect(body.photoId).toBeUndefined()

    // けっかから こたえあわせを もういちど見て、けっかに もどれる
    fireEvent.click(screen.getByRole("button", { name: /こたえあわせを もういちど/ }))
    fireEvent.click(await screen.findByRole("button", { name: "けっかに もどる" }))
    await screen.findByText("ミッション たっせい！")

    // 同じ写真で ほかの あそびかた(安全さがし)へ戻れる = 解析結果を捨てない
    fireEvent.click(screen.getByRole("button", { name: /ほかの あそびかた/ }))
    expect(await screen.findByText("あんぜん さがし")).toBeInTheDocument()
    expect(screen.getByText("たんけんモード")).toBeInTheDocument()
    expect(fetchMock.mock.calls.filter((call) => String(call[0]).includes("/api/hunter/analyze"))).toHaveLength(1)
  })

  it("does not fabricate a 0-point result when scoring fails: explains and offers re-analysis", async () => {
    installFetch(jsonResponse(409, { error: "expired", code: "session_expired" }))
    render(<HunterGame />)
    await playThroughToExplore()

    // 採点できなかったときは こたえあわせを飛ばして理由を伝える
    fireEvent.click(screen.getByText("ぜんぶ みつけた！こたえあわせへ"))
    await screen.findByText(SESSION_FAILURE_COPY.expired)
    expect(screen.queryByRole("group", { name: "こたえあわせの しゃしん" })).toBeNull()
    expect(screen.queryByText("がんばりポイント")).not.toBeInTheDocument()
    expect(screen.getByText("1こ みつけた がんばりは そのままだよ")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /もういちど AIに 見てもらう/ })).toBeInTheDocument()
    expect(mocks.mutate).not.toHaveBeenCalled()
  })

  it("keeps the explore back button on the mode screen instead of discarding the analysis", async () => {
    installFetch(jsonResponse(200, { mode: "explore", score: 0, matches: 0, total: 1, comboMax: 0, pointsAwarded: 0 }))
    render(<HunterGame />)
    await playThroughToExplore()
    fireEvent.click(screen.getByRole("button", { name: /もどる/ }))
    expect(await screen.findByText("あんぜん さがし")).toBeInTheDocument()
  })
})
