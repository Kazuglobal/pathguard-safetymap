import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/gemini-hazard", () => ({
  callGeminiVision: vi.fn(),
}))
// 実際の Claude は呼ばない(既定はキー無し = Gemini の経路)
vi.mock("@/lib/claude-vision", () => ({
  callClaudeVision: vi.fn(),
  hasClaudeApiKey: vi.fn(() => false),
  claudeVisionModel: vi.fn(() => "claude-haiku-5-5"),
}))

import { callClaudeVision, hasClaudeApiKey } from "@/lib/claude-vision"
import { callGeminiVision } from "@/lib/gemini-hazard"
import { REALTIME_VISION_DEFAULT_MODEL } from "@/lib/gemini-util"
import { ANALYZE_BUDGET_MS } from "@/lib/hunter/deadline"
import { analyzeHunterImage, isRetryableGeminiError } from "@/lib/hunter/hunter-ai"
import { KID_ACTION_BY_KIND } from "@/lib/hunter/kid-copy"
import type { PhotoCropper } from "@/lib/hunter/photo-crop"
import { pickQuiz } from "@/lib/hunter/quiz-bank"
import type { HunterAccidentSummary } from "@/lib/hunter/types"
import { CLAUDE_MAX_IMAGE_BASE64_CHARS } from "@/lib/vision/claude-image"

const accident: HunterAccidentSummary = {
  hasData: false, riskScore: 0, riskLevel: "safe", riskLabel: "安全", riskEmoji: "🟢", totalAccidents: 0,
  childInvolved: 0, topAccidentType: null, peakTimeSlot: null, kidMessage: "ゆだんは きんもつ",
}

/** 1600×1200 の PNG(ヘッダだけ。サイズの読み取りに使う)。 */
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
const PNG = `data:image/png;base64,${Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), 0x49, 0x48, 0x44, 0x52, ...be32(1600), ...be32(1200), 8, 2, 0, 0, 0,
]).toString("base64")}`

/** 切り出しをしない(写真全体だけで見直す)。 */
const noCrops: PhotoCropper = async (_image, regions) => regions.map(() => null)
/** どの候補も、写真の右下 1/4 を 800×600 で切り出す。 */
const quarterCrops: PhotoCropper = async (_image, regions) =>
  regions.map(() => ({ dataUrl: "data:image/webp;base64,CROP", area: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, size: { width: 800, height: 600 } }))
const opts = { sessionId: "sess", accidentSummary: accident, cropper: noCrops }

type Ask = "hidden" | "path" | "review"
type Reply = string | Error
/** 応答のスキーマから、どの依頼かを見分ける(スキーマを外したやり直しでは、依頼文から)。 */
function geminiAsk(prompt: string, config: any): Ask {
  const props = config.responseSchema?.properties
  if (!props) return claudeAsk(prompt)
  return props.points ? "review" : props.safePoints ? "path" : "hidden"
}
function claudeAsk(prompt: string): Ask {
  return prompt.includes("別の点検員が、1枚目の写真から") ? "review" : prompt.includes("担当は「歩く所") ? "path" : "hidden"
}

const corner = { evidence: "左の へいが 道を かくす", kind: "blind_corner", box_2d: [400, 100, 600, 300], focus: [500, 290], severity: "high", confidence: 0.85 }
const crossing = { evidence: "信号の ない 横断歩道", kind: "crossing_no_signal", box_2d: [650, 500, 800, 900], focus: [720, 700], severity: "high", confidence: 0.8 }
const survey = (points: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ imageUsable: true, dangerPoints: points, ...extra })
const keep = (id: number, extra: Record<string, unknown> = {}) => ({ id, check: "写っている", keep: true, confidence: 0.9, ...extra })
const review = (points: unknown[]) => JSON.stringify({ points })

const DEFAULTS: Record<Ask, Reply> = {
  hidden: survey([corner]),
  path: survey([crossing], { scene: { sidewalk: "none", signal: false, carPaths: [], detail: "歩道のない住宅街の道。" } }),
  review: review([keep(1), keep(2)]),
}

/** 依頼ごとに答えを決める。配列なら呼ばれた順に使う。 */
function answerWith(overrides: Partial<Record<Ask, Reply | Reply[]>>) {
  const queues = Object.fromEntries(
    (["hidden", "path", "review"] as const).map((ask) => [ask, [overrides[ask] ?? DEFAULTS[ask]].flat()]),
  ) as Record<Ask, Reply[]>
  return (ask: Ask): string => {
    const queue = queues[ask]
    const reply = queue.length > 1 ? queue.shift()! : queue[0]
    if (reply instanceof Error) throw reply
    return reply
  }
}
function mockGemini(overrides: Partial<Record<Ask, Reply | Reply[]>> = {}) {
  const answer = answerWith(overrides)
  vi.mocked(callGeminiVision).mockImplementation(async (_image, prompt, config) => answer(geminiAsk(prompt, config)))
}
function mockClaude(overrides: Partial<Record<Ask, Reply | Reply[]>> = {}) {
  const answer = answerWith(overrides)
  vi.mocked(hasClaudeApiKey).mockReturnValue(true)
  vi.mocked(callClaudeVision).mockImplementation(async ({ prompt }) => answer(claudeAsk(prompt)))
}
const geminiCalls = (ask: Ask) => vi.mocked(callGeminiVision).mock.calls.filter(([, prompt, config]) => geminiAsk(prompt, config) === ask)
const claudeCalls = (ask: Ask) => vi.mocked(callClaudeVision).mock.calls.map(([p]) => p).filter((p) => claudeAsk(p.prompt) === ask)
const kinds = (r: Awaited<ReturnType<typeof analyzeHunterImage>>) => r.hazards.map((h) => h.kind)

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(hasClaudeApiKey).mockReturnValue(false)
})

describe("analyzeHunterImage — さがす → 見直す → 仕上げ", () => {
  it("2 つの担当の候補を合わせて見直し、危険・問題・道のようすを返す", async () => {
    mockGemini({ review: review([keep(1, { evidence: "左の塀で先が見えない", onSite: "子どもの目の高さで確かめる" }), keep(2)]) })
    const r = await analyzeHunterImage(PNG, opts)
    expect(r.mode).toBe("explore")
    expect(kinds(r)).toEqual(["blind_corner", "crossing_no_signal"])
    expect(r.quiz.length).toBeGreaterThan(0)
    expect(r.scene).toEqual({ sidewalk: "none", signal: false, detail: "歩道のない住宅街の道。" })
    expect(r.reviewed).toBe(true)
    expect(r.parentNotes![0]).toEqual({ hazardId: "sess-0", evidence: "左の塀で先が見えない", onSite: "子どもの目の高さで確かめる" })
    expect(callGeminiVision).toHaveBeenCalledTimes(3)
    expect(vi.mocked(callGeminiVision).mock.calls.every((c) => c[3] === REALTIME_VISION_DEFAULT_MODEL)).toBe(true)
  })

  it("見直しで落とされた候補は出さず、種類の直しは文と行動にも効く", async () => {
    mockGemini({ review: review([{ id: 1, check: "先の道が見えている", keep: false }, keep(2, { kind: "turning_car" })]) })
    const r = await analyzeHunterImage(PNG, opts)
    expect(kinds(r)).toEqual(["turning_car"])
    expect(r.hazards[0].kidExplanation).toContain("曲がってくる")
    expect(r.hazards[0].safeAction).toBe(KID_ACTION_BY_KIND.turning_car)
  })

  describe("写真に信号機が写っているとき", () => {
    const scene = { sidewalk: "separated", signal: true, carPaths: [] }

    it("手前の脇道と奥の信号付き交差点で、種類・説明・行動・クイズを分ける", async () => {
      const far = { ...crossing, evidence: "奥の交差点の横断歩道", box_2d: [260, 350, 350, 550], focus: [300, 450], confidence: 0.75 }
      mockGemini({
        hidden: survey([]),
        path: survey([{ ...crossing, evidence: "手前の脇道を渡る所" }, far], { scene }),
        // 両方とも選択問題にする。奥の種類が信号の判定と矛盾していても補正する。
        review: review([
          keep(1, { kind: "crossing_no_signal", signalControlsCrossing: false, confidence: 0.8 }),
          keep(2, { kind: "crossing_no_signal", signalControlsCrossing: true, confidence: 0.75 }),
        ]),
      })
      const r = await analyzeHunterImage(PNG, opts)
      expect(r.scene?.signal).toBe(true)
      expect(kinds(r)).toEqual(["crossing_no_signal", "turning_car"])
      expect(r.hazards[0].kidExplanation).toContain("信号が ない")
      expect(r.hazards[1].kidExplanation).toContain("曲がってくる")
      for (const [i, kind] of (["crossing_no_signal", "turning_car"] as const).entries()) {
        expect(r.hazards[i].safeAction).toBe(KID_ACTION_BY_KIND[kind])
        const { question, explanation } = pickQuiz(kind, opts.sessionId, 0)
        expect(r.quiz[i]).toMatchObject({ kind: "choice", question, explanation })
      }
    })

    it.each([
      { kind: "crossing_no_signal", signalControlsCrossing: null },
      { kind: "crossing_no_signal" },
      { signalControlsCrossing: "不明" },
    ])("信号と横断の対応が不明なら、写真全体の信号で上書きしない (%j)", async (verdict) => {
      mockGemini({ hidden: survey([]), path: survey([crossing], { scene }), review: review([keep(1, verdict)]) })
      expect(kinds(await analyzeHunterImage(PNG, opts))).toEqual(["crossing_no_signal"])
    })

    it.each([true, null])("見直しが失敗しても、この横断の信号の判定だけを使う (%j)", async (signalControlsCrossing) => {
      mockGemini({
        hidden: survey([]),
        path: survey([{ ...crossing, signalControlsCrossing }], { scene }),
        review: new Error("Gemini request failed: 400 Bad Request"),
      })
      const r = await analyzeHunterImage(PNG, opts)
      expect(r.reviewed).toBe(false)
      expect(kinds(r)).toEqual([signalControlsCrossing ? "turning_car" : "crossing_no_signal"])
    })
  })

  it("拡大した画像を見出しつきで見せ、その中の位置を写真全体の位置へ直す", async () => {
    const near = { ...crossing, box_2d: [600, 600, 800, 800], focus: [700, 700] }
    mockGemini({ hidden: survey([]), path: survey([near]), review: review([keep(1, { focus: [200, 400] })]) })
    const r = await analyzeHunterImage(PNG, { ...opts, cropper: quarterCrops })
    const [, prompt, config] = geminiCalls("review")[0] as any
    expect(config.extraImages).toEqual([{ label: "2枚目: 候補1のまわりを拡大", dataUrl: "data:image/webp;base64,CROP" }])
    expect(prompt).toContain("見る画像: 2枚目(拡大)")
    // 切り出し(右下 1/4)の中の x0.4, y0.2 → 写真全体の x0.7, y0.6
    expect(r.hazards[0].focusPoint!.x).toBeCloseTo(0.7, 5)
    expect(r.hazards[0].focusPoint!.y).toBeCloseTo(0.6, 5)
  })

  it("切り出しに失敗しても、写真全体だけで見直す", async () => {
    mockGemini()
    const r = await analyzeHunterImage(PNG, { ...opts, cropper: async () => { throw new Error("no images") } })
    expect(geminiCalls("review")[0][2]).not.toHaveProperty("extraImages")
    expect(r.reviewed).toBe(true)
  })

  it("子どもに見せる文は、AI が何を書いても確かめた言葉だけになる", async () => {
    mockGemini({
      review: review([
        keep(1, { thing: "たかい へい", whyDangerous: "みちの はしを はなれて あるこう", safeAction: "run!", quiz: { question: "x", choices: ["a", "b"], explanation: "y" } }),
        keep(2),
      ]),
    })
    const r = await analyzeHunterImage(PNG, opts)
    expect(r.hazards[0].kidExplanation).toBe("左がわの たかい へいで、むこうが 見えないよ。車や 人が 出てくるかも。")
    expect(r.hazards[0].safeAction).toBe(KID_ACTION_BY_KIND.blind_corner)
    const shown = JSON.stringify([r.hazards.map((h) => [h.kidExplanation, h.safeAction]), r.quiz.map((q) => [q.question, q.choices, q.explanation])])
    expect(shown).not.toContain("はなれて あるこう")
    expect(shown).not.toContain("run!")
  })
})

describe("analyzeHunterImage — うまくいかないとき(遊びを止めない)", () => {
  it("見直しが失敗したら、1 回目で確かなものだけを決まった名前の文で出す", async () => {
    mockGemini({ path: survey([{ ...crossing, confidence: 0.55 }]), review: new Error("Gemini request failed: 400 Bad Request") })
    const r = await analyzeHunterImage(PNG, opts)
    expect(r.mode).toBe("explore")
    expect(r.reviewed).toBe(false)
    expect(kinds(r)).toEqual(["blind_corner"]) // 0.55 の候補は、見直しなしでは出さない
    expect(r.hazards[0].kidExplanation).toBe("左がわの かべや たてもので、むこうが 見えないよ。車や 人が 出てくるかも。")
  })

  it("1 回目の担当の片方が失敗しても、もう片方で続け、調べられなかった担当を結果に残す", async () => {
    const down = new Error("Gemini request failed: 503 Service Unavailable")
    mockGemini({ hidden: down, review: review([keep(1)]) })
    const withoutHidden = await analyzeHunterImage(PNG, opts)
    expect(kinds(withoutHidden)).toEqual(["crossing_no_signal"])
    expect(withoutHidden.missedSurveys).toEqual(["hidden"])
    // 読めない答えも、調べられなかったのと同じ
    mockGemini({ path: "ごめんなさい、わかりません", review: review([keep(1)]) })
    const withoutPath = await analyzeHunterImage(PNG, opts)
    expect(kinds(withoutPath)).toEqual(["blind_corner"])
    expect(withoutPath.missedSurveys).toEqual(["path"])
    // 両方が答えたときは付けない(「見つからなかった」担当は、調べてはいる)
    mockGemini({ hidden: survey([]), review: review([keep(1)]) })
    expect(await analyzeHunterImage(PNG, opts)).not.toHaveProperty("missedSurveys")
  })

  it("途中で切れて危険の一覧が無い答えは、「調べて 0 件」ではなく、調べられなかったものとして扱う", async () => {
    const cut = '{"imageUsable":true,"scene":{"sidewalk":"none","signal":false,"carPaths":["左の道から'
    mockGemini({ path: cut, review: review([keep(1)]) })
    const half = await analyzeHunterImage(PNG, opts)
    expect(kinds(half)).toEqual(["blind_corner"])
    expect(half.missedSurveys).toEqual(["path"])
    // 両方が切れたら「見つからなかった」とは言わない
    mockGemini({ hidden: cut, path: cut })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("parse_error")
    // 「判別できない」写真では、一覧が無くてもよい
    mockGemini({ hidden: '{"imageUsable":false}', path: '{"imageUsable":false}' })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("unusable")
  })

  it("両方の担当が失敗したら guide(ai_error)、読めない答えなら guide(parse_error)", async () => {
    mockGemini({ hidden: new Error("network down"), path: new Error("network down") })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("ai_error")
    mockGemini({ hidden: "これはJSONではありません", path: "これも" })
    expect((await analyzeHunterImage(PNG, { ...opts, allowRetry: false })).fallbackReason).toBe("parse_error")
    expect(geminiCalls("review")).toHaveLength(0)
  })

  it("片方の担当が失敗して、もう片方が 0 件なら「見つからなかった」ではなく「調べられなかった」と伝える", async () => {
    const safe = { safeKind: "guardrail", box_2d: [500, 0, 700, 300], focus: [600, 150] }
    const none = survey([], { safePoints: [safe] })
    mockGemini({ hidden: new Error("Gemini request failed: 400 Bad Request"), path: none })
    const failed = await analyzeHunterImage(PNG, opts)
    expect(failed.fallbackReason).toBe("ai_error")
    expect(failed.safePoints).toEqual([])
    mockGemini({ hidden: "これはJSONではありません", path: none })
    expect((await analyzeHunterImage(PNG, { ...opts, allowRetry: false })).fallbackReason).toBe("parse_error")
  })

  it("片方が「判別できない」と言い、もう片方も 0 件なら unusable(室内の写真など)", async () => {
    const unusable = JSON.stringify({ imageUsable: false, dangerPoints: [] })
    mockGemini({ hidden: survey([]), path: unusable })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("unusable")
    mockGemini({ hidden: unusable, path: survey([]) })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("unusable")
  })

  it("見直しに失敗して、残せるほど確かな候補も無ければ ai_error(「見つからなかった」とは言わない)", async () => {
    mockGemini({
      hidden: survey([{ ...corner, confidence: 0.6 }]), path: survey([{ ...crossing, confidence: 0.62 }]),
      review: new Error("Gemini request failed: 400 Bad Request"),
    })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("ai_error")
  })

  it("見直しが全部落としたら、1 回目でどれだけ確かでも危険を出さない(危険の無い道の写真で、作り話をしない)", async () => {
    mockGemini({
      hidden: survey([{ ...corner, confidence: 0.99 }]), path: survey([{ ...crossing, confidence: 0.95 }]),
      review: review([{ id: 1, keep: false }, { id: 2, keep: false }]),
    })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("empty")
  })

  it("片方の担当が失敗・判別できないときは、もう片方の候補が見直しで消えても、その理由を伝える", async () => {
    const dropped = review([{ id: 1, keep: false }])
    mockGemini({ hidden: new Error("Gemini request failed: 400 Bad Request"), review: dropped })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("ai_error")
    mockGemini({ hidden: JSON.stringify({ imageUsable: false, dangerPoints: [] }), review: dropped })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("unusable")
  })

  it("近くの事故データが無ければ、AI が書いた事故との関係は出さない", async () => {
    mockGemini({ review: review([keep(1, { accidentLink: "出会い頭" }), keep(2)]) })
    expect((await analyzeHunterImage(PNG, opts)).hazards.map((h) => h.accidentLink)).toEqual([null, null])
    const withData = { ...accident, hasData: true, totalAccidents: 3, topAccidentType: "出会い頭" }
    const r = await analyzeHunterImage(PNG, { ...opts, accidentSummary: withData })
    expect(r.hazards.find((h) => h.kind === "blind_corner")!.accidentLink).toBe("角での出会い頭")
  })

  it("切り出しが思わぬ形で失敗したら、記録に残して写真全体で見直す(写真や文面は記録しない)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    mockGemini()
    const r = await analyzeHunterImage(PNG, { ...opts, cropper: async () => { throw new TypeError(`boom ${PNG}`) } })
    expect(r.reviewed).toBe(true)
    expect(warn.mock.calls).toEqual([["[hunter] photo crop failed (TypeError)"]])
    warn.mockRestore()
  })

  it("切り出す方法を渡さなければ、写真全体だけで見直す", async () => {
    mockGemini()
    const r = await analyzeHunterImage(PNG, { sessionId: "sess", accidentSummary: accident })
    expect(r.reviewed).toBe(true)
    expect((geminiCalls("review")[0][2] as any).extraImages).toBeUndefined()
  })

  it("候補が無い・全部落とされたときは guide(empty)。安全の工夫は引き継ぐ", async () => {
    const safe = { safeKind: "guardrail", box_2d: [500, 0, 700, 300], focus: [600, 150] }
    mockGemini({ hidden: survey([]), path: survey([], { safePoints: [safe] }) })
    const none = await analyzeHunterImage(PNG, opts)
    expect(none.fallbackReason).toBe("empty")
    expect(none.safePoints[0].type).toBe("ガードレール")
    expect(none.quiz.length).toBeGreaterThan(0)
    expect(geminiCalls("review")).toHaveLength(0)

    mockGemini({ review: review([{ id: 1, keep: false }, { id: 2, keep: false }]) })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("empty")
  })

  it("両方が「判別できない」と言えば unusable。片方だけなら、候補のあるほうで続ける", async () => {
    const unusable = JSON.stringify({ imageUsable: false, dangerPoints: [corner] })
    mockGemini({ hidden: unusable, path: unusable })
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("unusable")
    mockGemini({ hidden: unusable, review: review([keep(1)]) })
    expect(kinds(await analyzeHunterImage(PNG, opts))).toEqual(["crossing_no_signal"])
  })

  it("一時的な失敗(503・429・空の応答)と読めない JSON は 1 回だけやり直す", async () => {
    for (const message of ["Gemini request failed: 503 Service Unavailable", "Gemini request failed: 429 Too Many Requests", "Gemini response did not contain text output"]) {
      vi.mocked(callGeminiVision).mockClear()
      mockGemini({ hidden: [new Error(message), survey([corner])] })
      expect(kinds(await analyzeHunterImage(PNG, opts))).toContain("blind_corner")
      expect(geminiCalls("hidden")).toHaveLength(2)
    }
    vi.mocked(callGeminiVision).mockClear()
    mockGemini({ path: ["おっと、JSONを忘れました", survey([crossing])] })
    expect(kinds(await analyzeHunterImage(PNG, opts))).toContain("crossing_no_signal")
    expect(geminiCalls("path")).toHaveLength(2)
  })

  it("依頼の形を断られたら(400)、無くても答えられる指定を外して 1 回だけやり直す(Claude が止まったときの代わりを、形のせいで失わない)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const rejected = new Error("Gemini request failed: 400 Bad Request - Invalid value at 'generation_config.thinking_config.thinking_level'")
    mockGemini({
      hidden: [rejected, survey([corner])],
      // 外したあとに読めない答えが来たら、外したまま出し直させる
      path: [rejected, "おっと、JSONを忘れました", survey([crossing])],
      review: [rejected, review([keep(1), keep(2)])],
    })
    const r = await analyzeHunterImage(PNG, { ...opts, cropper: quarterCrops })
    expect(kinds(r)).toEqual(["blind_corner", "crossing_no_signal"])
    expect(r.reviewed).toBe(true)
    for (const [ask, times] of [["hidden", 2], ["path", 3], ["review", 2]] as const) {
      const [first, ...again] = geminiCalls(ask).map(([, , config]) => config!)
      expect(again).toHaveLength(times - 1)
      expect(first.responseSchema).toBeDefined()
      expect(first.thinkingLevel).toBe(ask === "review" ? undefined : "LOW")
      for (const config of again) {
        expect(config).not.toHaveProperty("responseSchema")
        expect(config).not.toHaveProperty("thinkingLevel")
        // JSON で答えさせることと、拡大した画像は残す
        expect(config.responseMimeType).toBe("application/json")
        expect(config.extraImages?.length ?? 0).toBe(ask === "review" ? 2 : 0)
      }
    }
    // 断られ続けていることに気づけるように残す(断りの文面は残さない)
    expect(warn.mock.calls.flat().filter((line) => String(line).includes("rejected the request"))).toHaveLength(3)
    expect(warn.mock.calls.flat().join()).not.toContain("generation_config")
    warn.mockRestore()
  })

  it("形を外しても断られたらあきらめる。直らない失敗(403)と、allowRetry=false のときはやり直さない", async () => {
    const fail = (message: string) => mockGemini({ hidden: new Error(message), path: new Error(message) })
    fail("Gemini request failed: 400 Bad Request")
    expect((await analyzeHunterImage(PNG, opts)).fallbackReason).toBe("ai_error")
    expect(callGeminiVision).toHaveBeenCalledTimes(4)
    vi.mocked(callGeminiVision).mockClear()
    fail("Gemini request failed: 403 Forbidden")
    await analyzeHunterImage(PNG, opts)
    expect(callGeminiVision).toHaveBeenCalledTimes(2)
    vi.mocked(callGeminiVision).mockClear()
    fail("Gemini request failed: 400 Bad Request")
    await analyzeHunterImage(PNG, { ...opts, allowRetry: false })
    expect(callGeminiVision).toHaveBeenCalledTimes(2)
    vi.mocked(callGeminiVision).mockClear()
    mockGemini({ hidden: new Error("Gemini request failed: 503 x"), path: new Error("Gemini request failed: 503 x") })
    expect((await analyzeHunterImage(PNG, { ...opts, allowRetry: false })).fallbackReason).toBe("ai_error")
    expect(callGeminiVision).toHaveBeenCalledTimes(2)
  })

  it("1 回目で持ち時間を使い切ったら見直しを始めない(画面の 95 秒を超えない)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    try {
      const answer = answerWith({})
      vi.mocked(callGeminiVision).mockImplementation(async (_i, prompt, config) => {
        // 残り 16 秒。計測では見直しの半分がこの時間で終わらないので、始めずに 1 回目の結果を出す
        vi.setSystemTime(Date.now() + ANALYZE_BUDGET_MS / 2 - 8_000)
        return answer(geminiAsk(prompt, config))
      })
      const r = await analyzeHunterImage(PNG, opts)
      expect(geminiCalls("review")).toHaveLength(0)
      expect(r.reviewed).toBe(false)
      expect(r.mode).toBe("explore")
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("analyzeHunterImage — Claude(Haiku 5.5)を先に使う", () => {
  const cornerPx = { ...corner, box_2d: undefined, box: [160, 480, 480, 720], focus: [464, 600] }
  const nearPx = { ...crossing, box_2d: undefined, box: [960, 720, 1280, 960], focus: [1120, 840] }
  const PX = { hidden: survey([cornerPx]), path: survey([nearPx], { scene: { sidewalk: "none", signal: false } }) }

  it("ピクセル座標で頼み、写真全体と拡大画像それぞれの大きさで 0..1 に直す", async () => {
    mockClaude({ ...PX, review: review([keep(1, { focus: [320, 120] }), keep(2, { focus: [320, 120] })]) })
    const r = await analyzeHunterImage(PNG, { ...opts, cropper: quarterCrops })
    expect(callGeminiVision).not.toHaveBeenCalled()
    expect(r.model).toBe("claude-haiku-5-5")

    const [first] = claudeCalls("hidden")
    expect(first.mediaType).toBe("image/png")
    expect(first.effort).toBe("low")
    expect(first.prompt).toContain("幅 1600 ピクセル × 高さ 1200 ピクセル")
    expect(first.prompt).not.toContain("0〜1000")
    const [second] = claudeCalls("review")
    // 「中」にしても正確さは変わらず、長く待つ 1 割の時間だけが 28 秒 → 36 秒に延びた
    expect(second).toMatchObject({ effort: "low", timeoutMs: 35_000 })
    expect(second.extraImages!.map((i) => i.label)).toEqual(["2枚目: 候補1のまわりを拡大", "3枚目: 候補2のまわりを拡大"])
    expect(second.prompt).toContain("2枚目(拡大・幅 800 × 高さ 600 ピクセル)")

    // 候補 2: 拡大(800×600)の中の [320, 120] = x0.4, y0.2 → 写真全体の x0.7, y0.6
    const crossingHazard = r.hazards.find((h) => h.kind === "crossing_no_signal")!
    expect(crossingHazard.focusPoint!.x).toBeCloseTo(0.7, 5)
    expect(crossingHazard.focusPoint!.y).toBeCloseTo(0.6, 5)
    // 候補 1: 直した位置が元の場所から離れすぎているので、1 回目の位置を使う
    const cornerHazard = r.hazards.find((h) => h.kind === "blind_corner")!
    expect(cornerHazard.focusPoint!.x).toBeCloseTo(464 / 1600, 5)
  })

  it.each([
    { signal: true, controlled: true, kind: "turning_car" },
    { signal: true, controlled: false, kind: "crossing_no_signal" },
    { signal: true, controlled: null, kind: "crossing_no_signal" },
    { signal: false, controlled: true, kind: "turning_car" },
    { signal: false, controlled: false, kind: "crossing_no_signal" },
  ] as const)("Claude で全景の横断位置を見直し、候補ごとの信号判定を使う (%j)", async ({ signal, controlled, kind }) => {
    mockClaude({
      hidden: survey([]),
      path: survey([{ ...nearPx, signalControlsCrossing: false }], { scene: { sidewalk: "unknown", signal } }),
      review: review([keep(1, { kind: "crossing_no_signal", signalControlsCrossing: controlled, confidence: 0.8 })]),
    })
    const r = await analyzeHunterImage(PNG, { ...opts, cropper: quarterCrops })
    const { prompt } = claudeCalls("review")[0]
    expect(prompt).toContain("候補1: 横断 / 1枚目の位置 [1120,840]")
    expect(prompt).not.toContain(nearPx.evidence)
    expect(r.reviewed).toBe(true)
    expect(r.scene?.signal).toBe(signal)
    expect(kinds(r)).toEqual([kind])
    expect(r.hazards[0].kidExplanation).toContain(controlled ? "曲がってくる" : "信号が ない")
    expect(r.hazards[0].safeAction).toBe(KID_ACTION_BY_KIND[kind])
    const { question, explanation } = pickQuiz(kind, opts.sessionId, 0)
    expect(r.quiz[0]).toMatchObject({ kind: "choice", question, explanation })
  })

  it.each([
    { signal: true, survey: null, review: null, kind: "turning_car" },
    { signal: true, survey: undefined, review: undefined, kind: "turning_car" },
    // どちらか 1 回でも「この横断に信号は無い」と答えていれば、奥の別の信号機で上書きしない
    { signal: true, survey: false, review: null, kind: "crossing_no_signal" },
    { signal: true, survey: null, review: false, kind: "crossing_no_signal" },
    // 信号機がどこにも写っていない
    { signal: false, survey: null, review: null, kind: "crossing_no_signal" },
  ] as const)("写っている信号機がこの横断のものか Claude が分からないときは、「信号が ない」と言い切らない (%j)", async (c) => {
    const evidence = "手前に横断歩道がある。信号機は写っていない。"
    const verdict = (signalControlsCrossing: boolean | null | undefined) => ({ kind: "crossing_no_signal", signalControlsCrossing, evidence })
    mockClaude({
      hidden: survey([]),
      path: survey([{ ...nearPx, ...verdict(c.survey) }], { scene: { sidewalk: "separated", signal: c.signal } }),
      review: review([keep(1, verdict(c.review))]),
    })
    const r = await analyzeHunterImage(PNG, opts)
    expect(kinds(r)).toEqual([c.kind])
    expect(r.hazards[0].kidExplanation).toContain(c.kind === "turning_car" ? "曲がってくる" : "信号が ない")
    // おうちの人むけの根拠にも、「信号機は写っていない」を残さない
    if (c.kind === "turning_car") expect(r.parentNotes![0].evidence).toContain("写っている信号機が、この横断のものかは")
    else expect(r.parentNotes![0].evidence).toBe(evidence)
  })

  it("「分からない」を「曲がってくる車」にしても、同じ横断歩道に同じ危険を 2 つ並べない", async () => {
    const unclear = { signalControlsCrossing: null }
    const wide = { ...nearPx, ...unclear, box: [190, 740, 1070, 830], focus: [590, 790] }
    const edge = { ...nearPx, ...unclear, kind: "turning_car", box: [890, 730, 1160, 850], focus: [1020, 800], confidence: 0.5 }
    mockClaude({
      hidden: survey([]),
      path: survey([wide, edge], { scene: { sidewalk: "none", signal: true } }),
      review: review([keep(1, { ...unclear, kind: "crossing_no_signal" }), keep(2, { ...unclear, kind: "turning_car" })]),
    })
    expect(kinds(await analyzeHunterImage(PNG, opts))).toEqual(["turning_car"])
  })

  it.each([
    { name: "横断を見る担当と見直しを Gemini が答えた", path: new Error("overloaded"), geminiPath: true },
    { name: "見直しだけ Gemini が答えた", path: undefined, geminiPath: false },
  ])("横断を最後に見たのが Gemini なら、Claude 用の決まりを当てはめない ($name)", async ({ path, geminiPath }) => {
    const scene = { sidewalk: "separated", signal: true }
    const judged = { kind: "crossing_no_signal" }
    mockClaude({
      hidden: survey([]),
      path: path ?? survey([{ ...nearPx, ...judged, signalControlsCrossing: null }], { scene }),
      review: new Error("overloaded"),
    })
    mockGemini({ ...(geminiPath ? { path: survey([crossing], { scene }) } : {}), review: review([keep(1, judged)]) })
    expect(kinds(await analyzeHunterImage(PNG, opts))).toEqual(["crossing_no_signal"])
  })

  it("1 回目の両方で Claude が失敗したら Gemini に切り替え、見直しでは Claude を試さない", async () => {
    mockClaude({ hidden: new Error("overloaded"), path: new Error("overloaded") })
    mockGemini()
    const r = await analyzeHunterImage(PNG, opts)
    expect(callClaudeVision).toHaveBeenCalledTimes(2)
    expect(geminiCalls("review")).toHaveLength(1)
    // Gemini には Gemini 用(0〜1000)の座標で頼む
    expect(geminiCalls("hidden")[0][1]).toContain("0〜1000")
    expect(r.model).toBeUndefined()
    expect(r.hazards).toHaveLength(2)
  })

  it("Claude の答えに一覧が無いときも、読めない答えと同じく、その依頼だけ Gemini に頼む", async () => {
    mockClaude({ ...PX, path: '{"imageUsable":true,"scene":{"sidewalk":"none"}}', review: '{"signalMap":[]}' })
    mockGemini()
    const r = await analyzeHunterImage(PNG, opts)
    expect(["hidden", "path", "review"].map((ask) => geminiCalls(ask as Ask).length)).toEqual([0, 1, 1])
    expect(kinds(r)).toEqual(["blind_corner", "crossing_no_signal"])
    expect(r.reviewed).toBe(true)
    expect(r).not.toHaveProperty("missedSurveys")
  })

  it("見直しだけ Claude が失敗したら、見直しを Gemini に頼む", async () => {
    mockClaude({ ...PX, review: "ごめんなさい、わかりません" })
    mockGemini()
    const r = await analyzeHunterImage(PNG, opts)
    expect(callGeminiVision).toHaveBeenCalledTimes(1)
    expect(geminiCalls("review")).toHaveLength(1)
    expect(r.reviewed).toBe(true)
    expect(r.model).toBe("claude-haiku-5-5")
  })

  it("大きさが読めない写真・Claude の上限(10 MB)を超える写真は、最初から Gemini で解析する", async () => {
    vi.mocked(hasClaudeApiKey).mockReturnValue(true)
    mockGemini()
    await analyzeHunterImage("data:image/png;base64,x", opts)
    await analyzeHunterImage(PNG + "A".repeat(CLAUDE_MAX_IMAGE_BASE64_CHARS), opts)
    expect(callClaudeVision).not.toHaveBeenCalled()
  })

  it("AI を 1 回呼ぶごとに、失敗した分も実トークンで使用量を 1 件渡す。記録が壊れても解析は止めない", async () => {
    vi.mocked(hasClaudeApiKey).mockReturnValue(true)
    vi.mocked(callClaudeVision).mockImplementation(async (params) => {
      if (claudeAsk(params.prompt) === "hidden") throw Object.assign(new Error("overloaded"), { status: 529 })
      params.onUsage?.({ inputTokens: 3000, outputTokens: 400 })
      return answerWith({ ...PX, review: review([keep(1), keep(2)]) })(claudeAsk(params.prompt))
    })
    vi.mocked(callGeminiVision).mockImplementation(async (_i, prompt, config, _m, report) => {
      report?.({ inputTokens: 2000, outputTokens: 900 })
      return answerWith({})(geminiAsk(prompt, config))
    })
    const onUsage = vi.fn()
    await analyzeHunterImage(PNG, { ...opts, onUsage })
    const entries = onUsage.mock.calls.map(([u]) => u)
    expect(entries).toHaveLength(4)
    expect(entries).toContainEqual({ provider: "anthropic", model: "claude-haiku-5-5", inputTokens: 0, outputTokens: 0, ok: false })
    expect(entries).toContainEqual({ provider: "gemini", inputTokens: 2000, outputTokens: 900, ok: true })
    expect(entries.filter((u) => u.provider === "anthropic" && u.ok)).toHaveLength(2)

    const broken = vi.fn(() => { throw new Error("db down") })
    expect((await analyzeHunterImage(PNG, { ...opts, onUsage: broken })).mode).toBe("explore")
  })
})

describe("isRetryableGeminiError", () => {
  it("treats 429 and 5xx as retryable", () => {
    expect(isRetryableGeminiError(new Error("Gemini request failed: 429 Too Many Requests"))).toBe(true)
    expect(isRetryableGeminiError(new Error("Gemini request failed: 500 Internal"))).toBe(true)
    expect(isRetryableGeminiError(new Error("Gemini request failed: 503 Service Unavailable"))).toBe(true)
  })

  it("treats empty candidates and network blips as retryable", () => {
    expect(isRetryableGeminiError(new Error("Gemini response did not contain text output"))).toBe(true)
    expect(isRetryableGeminiError(new TypeError("fetch failed"))).toBe(true)
    expect(isRetryableGeminiError(new Error("ECONNRESET"))).toBe(true)
  })

  it("treats 4xx (except 429) and input errors as permanent", () => {
    expect(isRetryableGeminiError(new Error("Gemini request failed: 400 Bad Request"))).toBe(false)
    expect(isRetryableGeminiError(new Error("Gemini request failed: 403 Forbidden"))).toBe(false)
    expect(isRetryableGeminiError(new Error("画像データが不足しています"))).toBe(false)
    expect(isRetryableGeminiError(new Error("network down"))).toBe(false)
  })
})
