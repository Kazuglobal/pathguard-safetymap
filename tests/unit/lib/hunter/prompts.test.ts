import { describe, expect, it } from "vitest"

import { buildReviewResponseSchema, buildSurveyResponseSchema } from "@/lib/hunter/ai-request-schema"
import { KID_DANGER_KINDS } from "@/lib/hunter/kid-copy"
import { KIND_GUIDE, kindGuideLines } from "@/lib/hunter/kind-guide"
import { buildReviewPrompt, type ReviewCandidate } from "@/lib/hunter/review-prompt"
import { buildSurveyPrompt, SURVEY_KINDS, SURVEY_THEMES } from "@/lib/hunter/survey-prompt"
import type { HunterAccidentSummary } from "@/lib/hunter/types"

const none: HunterAccidentSummary = {
  hasData: false, riskScore: 0, riskLevel: "safe", riskLabel: "", riskEmoji: "", totalAccidents: 0,
  childInvolved: 0, topAccidentType: null, peakTimeSlot: null, kidMessage: "",
}
const PIXELS = { pixels: { width: 1659, height: 2212 } }

describe("危険の種類の定義", () => {
  it("すべての種類に、出してよい条件と囲む所がある", () => {
    for (const kind of KID_DANGER_KINDS) {
      expect(KIND_GUIDE[kind].when.length).toBeGreaterThan(3)
      expect(KIND_GUIDE[kind].box).toContain("focus")
      expect(kindGuideLines()).toContain(`- ${kind}: `)
    }
  })

  it("1 回目の 2 つの担当で、すべての種類をもれなく・重ならずに受け持つ(other は両方)", () => {
    const all = SURVEY_THEMES.flatMap((t) => SURVEY_KINDS[t]).filter((k) => k !== "other")
    expect([...all].sort()).toEqual(KID_DANGER_KINDS.filter((k) => k !== "other").sort())
    for (const theme of SURVEY_THEMES) expect(SURVEY_KINDS[theme]).toContain("other")
  })
})

describe("1 回目「さがす」の依頼文", () => {
  it("担当の種類だけを並べ、見えたことを先に書かせ、物の名前だけの候補を禁じる", () => {
    const hidden = buildSurveyPrompt("hidden", none, "box2d")
    const path = buildSurveyPrompt("path", none, "box2d")
    expect(hidden).toContain("- blind_corner: ")
    expect(hidden).not.toContain("- no_sidewalk: ")
    expect(path).toContain("- no_sidewalk: ")
    expect(path).not.toContain("- blind_corner: ")
    for (const prompt of [hidden, path]) {
      expect(prompt.indexOf("【1. 先に、見えたことを書き出す")).toBeLessThan(prompt.indexOf("【2. 次の順番で写真を見て"))
      expect(prompt).toContain("物が写っているだけでは候補にしない")
      expect(prompt).toContain("モザイクは顔や番号をかくしたもの")
    }
    expect(hidden).toContain("シャッターが閉まっていても")
    expect(path).toContain("目の前を横切る道へ出る所(横断歩道や停止線が無くても)")
    expect(path).toContain("signalControlsCrossing")
    expect(hidden).not.toContain("signalControlsCrossing")
    // 安全の工夫は片方だけに頼む(同じ物が 2 回出ないように)
    expect(path).toContain("safePoints")
    expect(hidden).not.toContain('"safePoints"')
  })

  it("位置の書き方は AI ごとに変え、focus を枠より先に書かせる", () => {
    const gemini = buildSurveyPrompt("hidden", none, "box2d")
    const claude = buildSurveyPrompt("hidden", none, PIXELS)
    expect(gemini).toContain("box_2d は [ymin, xmin, ymax, xmax]")
    expect(claude).toContain("幅 1659 ピクセル × 高さ 2212 ピクセル")
    expect(claude).toContain("box は [x1, y1, x2, y2]")
    expect(claude).not.toContain("0〜1000")
    expect(gemini.indexOf('"focus":')).toBeLessThan(gemini.indexOf('"box_2d":'))
    expect(claude.indexOf('"focus":')).toBeLessThan(claude.indexOf('"box":'))
    for (const prompt of [gemini, claude]) expect(prompt).toContain("車や人があらわれる点")
  })

  it("近くの事故は探す順番のヒントで、担当に合う種類だけを名指しする。写真に無いものは足させない", () => {
    const accident = { ...none, hasData: true, totalAccidents: 12, childInvolved: 3, topAccidentType: "出会い頭", topAccidentTypes: ["出会い頭", "横断中"] }
    const hidden = buildSurveyPrompt("hidden", accident, "box2d")
    expect(hidden).toContain("まず「見通しの悪い角(blind_corner)」")
    expect(hidden).toContain("出会い頭、横断中")
    expect(hidden).toContain("写真に写っていなければ、何も足さない")
    expect(buildSurveyPrompt("path", accident, "box2d")).not.toContain("(blind_corner)」")
    expect(buildSurveyPrompt("path", none, "box2d")).not.toContain("この場所の近くの事故")
  })
})

describe("2 回目「見直す」の依頼文", () => {
  const candidate = (over: Partial<ReviewCandidate> = {}): ReviewCandidate => ({
    kind: "blind_corner", focus: { x: 0.4, y: 0.2 }, evidence: "左の塀で先が見えない",
    crop: { number: 2, size: { width: 800, height: 600 }, photoFocus: { x: 0.5, y: 0.75 } }, ...over,
  })
  const input = (candidates: ReviewCandidate[]) => ({ candidates, scene: { sidewalk: "none" as const, signal: true, detail: null }, accident: none })

  it("候補ごとに、見る画像と、その画像の中のめやすの点を書く", () => {
    const gemini = buildReviewPrompt(input([candidate(), candidate({ kind: "no_sidewalk", crop: null })]), "box2d")
    expect(gemini).toContain("候補1: blind_corner(見通しの悪い角) / 根拠「左の塀で先が見えない」 / 見る画像: 2枚目(拡大) / focus のめやす [200,400]")
    expect(gemini).toContain("候補2: no_sidewalk(歩道のない道)")
    expect(gemini).toContain("見る画像: 1枚目 / focus")
    const claude = buildReviewPrompt(input([candidate()]), PIXELS)
    expect(claude).toContain("2枚目(拡大・幅 800 × 高さ 600 ピクセル) / focus のめやす [320,120]")
  })

  it("初回も見直しも、同じ交差点の対面の信号と、別の交差点の信号を区別させる", () => {
    for (const coords of ["box2d", PIXELS] as const) {
      const review = buildReviewPrompt(input([candidate({ kind: "crossing_no_signal" })]), coords)
      expect(review).toContain("入口と出口の横断歩道は重複にしない")
      for (const prompt of [buildSurveyPrompt("path", none, coords), review]) {
        expect(prompt).toContain("同じ交差点")
        expect(prompt).toContain("手前の横断歩道と奥の横断歩道")
        expect(prompt).toContain("stopLine")
        expect(prompt).toContain("同じ横断歩道の中央と端を2種類に分けない")
        expect(prompt).toContain("entryCrossing")
        expect(prompt).toContain("exitCrossing")
        expect(prompt.indexOf('"signalMap"')).toBeGreaterThan(0)
        expect(prompt.indexOf('"signalMap"')).toBeLessThan(prompt.indexOf('"signalControlsCrossing"'))
        expect(prompt).toContain("停止線")
        expect(prompt).toContain("別の交差点")
        expect(prompt).toContain("対応が分からなければ null")
      }
    }
  })

  it("横断の見直しでは初回の結論を伏せ、1枚目の場所と拡大後の位置を区別する", () => {
    const crossing = candidate({ kind: "crossing_no_signal", evidence: "奥の信号は無関係" })
    const turning = candidate({ kind: "turning_car", evidence: "信号のある交差点", crop: null })
    const prompt = buildReviewPrompt(input([crossing, turning]), "box2d")
    expect(prompt).toContain("候補1: 横断 / 1枚目の位置 [750,500]")
    expect(prompt).toContain("2枚目(拡大) / focus のめやす [200,400]")
    expect(prompt).toContain("候補2: 横断 / 見る画像: 1枚目")
    expect(prompt).not.toContain("奥の信号は無関係")
    expect(prompt).not.toContain("信号のある交差点")
    expect(buildReviewPrompt(input([crossing]), PIXELS)).toContain("1枚目の位置 [830,1659]")
  })

  it("落としてよい理由と、落とす理由にならないことを分けて書く(正しい候補を落としすぎない)", () => {
    const prompt = buildReviewPrompt(input([candidate()]), "box2d")
    expect(prompt).toContain("keep を false にするのは、次のどれかが写真ではっきり分かるときだけ")
    expect(prompt).toContain("次は落とす理由にならない: 遠い・小さい")
    expect(prompt).toContain("歩くあいだ気をつける区間")
    expect(prompt).toContain("signalControlsCrossing")
    expect(prompt).toContain("対応が分からなければ null")
    expect(prompt).toContain("true の横断は crossing_no_signal ではなく turning_car")
    expect(prompt).not.toContain("信号機: 写っている")
  })

  it("Claude には落としてよい理由を絞り、実際に多かったまちがった理由を打ち消す。Gemini の文は変えない", () => {
    const claude = buildReviewPrompt(input([candidate()]), PIXELS)
    const gemini = buildReviewPrompt(input([candidate()]), "box2d")
    for (const reason of ["いま車や人が写っていない", "角の先の道が少し見えている", "ちがう危険が近い・重なって見える", "しま模様の横断歩道が写っていない"]) {
      expect(claude.indexOf(reason)).toBeGreaterThan(claude.indexOf("次は落とす理由にならない"))
      expect(gemini).not.toContain(reason)
    }
    // 0.45 より低いと、残しても表に出ない(下の「confidence」の決まりと sanitize の足切り)
    expect(claude).toContain("迷ったら残して、confidence を 0.45〜0.55 にする")
    // 同じ1本の横断歩道の右と左は、種類がちがっても 1 つにしてよい(「ちがう危険は両方残す」と食いちがわない)
    const sameCrossing = claude.indexOf("同じ1本の横断歩道を指している(右と左、中央と端は同じ1本)")
    expect(sameCrossing).toBeGreaterThan(0)
    expect(sameCrossing).toBeLessThan(claude.indexOf("次は落とす理由にならない"))
    expect(claude).not.toContain("ほかの候補と同じ場所の、同じ危険(よいほうだけを残す")
    expect(gemini).toContain("ほかの候補と同じ場所の、同じ危険(よいほうだけを残す")
  })

  it("子ども向けの文・行動・クイズは書かせない(確かめた言葉で組み立てるため)", () => {
    const prompt = buildReviewPrompt(input([candidate()]), "box2d")
    for (const word of ["whyDangerous", "safeAction", "quiz", "choices"]) expect(prompt).not.toContain(word)
  })
})

describe("Gemini の応答スキーマ", () => {
  /** propertyOrdering は properties のキーと完全に一致させる(ずれると Gemini が 400 を返す)。 */
  function expectOrdered(node: any) {
    if (!node || typeof node !== "object") return
    if (node.properties) {
      if (node.propertyOrdering) expect([...node.propertyOrdering].sort()).toEqual(Object.keys(node.properties).sort())
      for (const key of node.required ?? []) expect(Object.keys(node.properties)).toContain(key)
      Object.values(node.properties).forEach(expectOrdered)
    }
    if (node.items) expectOrdered(node.items)
  }

  it("並びと必須の項目が、どの担当・どの形式でも項目と一致する", () => {
    for (const theme of SURVEY_THEMES) for (const format of ["box2d", "region"] as const) expectOrdered(buildSurveyResponseSchema(theme, format))
    expectOrdered(buildReviewResponseSchema())
  })

  it("見えたこと → 種類 → focus → 枠 の順に書かせ、種類は担当のものだけに絞る", () => {
    const schema = buildSurveyResponseSchema("hidden") as any
    expect(schema.propertyOrdering.slice(0, 3)).toEqual(["imageUsable", "scene", "dangerPoints"])
    const point = schema.properties.dangerPoints.items
    expect(point.propertyOrdering).toEqual(["evidence", "kind", "focus", "box_2d", "severity", "confidence"])
    expect(point.properties.kind.enum).toEqual(SURVEY_KINDS.hidden)
    // 根拠と focus は必須にしない(欠けても枠の中心で採点でき、拒否されたときの影響を小さくする)
    expect(point.required).toEqual(["kind", "box_2d", "severity", "confidence"])
  })

  it("横断ごとの信号は、歩く所の担当と見直しで不明(null)も答えられる", () => {
    const path = buildSurveyResponseSchema("path").properties.dangerPoints.items
    const review = buildReviewResponseSchema().properties.points.items
    for (const point of [path, review]) {
      expect(point.properties.signalControlsCrossing).toEqual({ type: "BOOLEAN", nullable: true })
      expect(point.required).not.toContain("signalControlsCrossing")
    }
  })

  it("全景で交差点ごとに入口・出口の横断を挙げてから、各候補を判定する", () => {
    const path = buildSurveyResponseSchema("path")
    const review = buildReviewResponseSchema()
    expect(path.properties.scene.propertyOrdering[0]).toBe("signalMap")
    expect(review.propertyOrdering).toEqual(["signalMap", "points"])
    expect(review.properties.signalMap.items.propertyOrdering).toEqual(["entryCrossing", "stopLine", "crossStreet", "exitCrossing", "light"])
    expect(buildSurveyResponseSchema("hidden").properties.scene.properties).not.toHaveProperty("signalMap")
  })

  it("見直しは、確かめたこと(check)を書いてから残すかどうかを決めさせる", () => {
    const point = (buildReviewResponseSchema() as any).properties.points.items
    expect(point.propertyOrdering.slice(0, 6)).toEqual(["id", "check", "keep", "signalControlsCrossing", "kind", "focus"])
    expect(point.required).toEqual(["id", "check", "keep"])
    expect(point.properties.kind.enum).toEqual([...KID_DANGER_KINDS])
  })
})
