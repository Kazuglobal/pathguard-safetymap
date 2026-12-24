import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("framer-motion", () => {
  // 本物と同じく、同じタグには毎回同じ部品を返す(描画のたびに作り直すと、押す直前にボタンが差し替わる)
  const parts = new Map<string, any>()
  const partFor = (Tag: any) => {
    const part = parts.get(Tag) ?? (({ children, initial, animate, exit, transition, ...p }: any) => <Tag {...p}>{children}</Tag>)
    parts.set(Tag, part)
    return part
  }
  return {
    motion: new Proxy({}, { get: (_t, tag) => partFor(String(tag)) }),
    AnimatePresence: ({ children }: any) => <>{children}</>,
    useReducedMotion: () => true,
  }
})

import { AnswerRevealScreen } from "@/components/safety-quest/hunter/answer-reveal/answer-reveal-screen"
import { accidentLine, sceneLine } from "@/components/safety-quest/hunter/answer-reveal/parent-notes"
import { buildRevealItems, buildSafeRevealItems } from "@/lib/hunter/reveal"
import type { HunterAccidentSummary, HunterHazard } from "@/lib/hunter/types"

function hazard(id: string, type: string, extra: Partial<HunterHazard> = {}): HunterHazard {
  return {
    id,
    type,
    region: { x: 0.2, y: 0.2, w: 0.2, h: 0.2 },
    severity: "high",
    kidExplanation: "みぎの かどが みえにくいよ。",
    safeAction: "とまって みよう。",
    confidence: 0.8,
    kind: "blind_corner",
    ...extra,
  }
}

const hazards = [
  hazard("a", "見通しの悪い角"),
  hazard("b", "曲がってくる車", { kind: "turning_car", severity: "medium", kidExplanation: "くるまが まがって くるよ。" }),
  hazard("c", "水がたまる道", { kind: "flood_dip", severity: "low", kidExplanation: "みずが たまるよ。" }),
]

const accident: HunterAccidentSummary = {
  hasData: true,
  riskScore: 50,
  riskLevel: "medium",
  riskLabel: "",
  riskEmoji: "",
  totalAccidents: 12,
  childInvolved: 2,
  topAccidentType: "出会い頭",
  peakTimeSlot: null,
  kidMessage: "",
}

function renderScreen(onDone = vi.fn()) {
  const items = buildRevealItems(
    hazards,
    [
      { hazardId: "a", understood: true },
      { hazardId: "b", understood: false },
    ],
    [{ hazardId: "a", evidence: "角の へいが 右から来る車を かくしている" }],
  )
  render(<AnswerRevealScreen imageUrl="x.jpg" items={items} accident={accident} doneLabel="けっかを みる" onDone={onDone} />)
  return onDone
}

describe("AnswerRevealScreen", () => {
  it("puts a numbered, labelled marker on the photo for every hazard (found or missed)", () => {
    renderScreen()
    expect(screen.getByRole("button", { name: "1ばん 見通しの悪い角（わかった）" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "2ばん 曲がってくる車（みつけた）" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "3ばん 水がたまる道（つぎは みつけよう）" })).toBeInTheDocument()
    // ルビ(<rt>)で文字が分かれるので、段落の textContent で確かめる
    expect(
      screen.getByText((_, el) => el?.tagName === "H3" && /ところが 3こ あったよ/.test(el.textContent ?? "")),
    ).toBeInTheDocument()
  })

  it("walks through hazards one by one with the photo marker selected", () => {
    renderScreen()
    fireEvent.click(screen.getByRole("button", { name: "1ばんから みる" }))
    expect(screen.getByRole("button", { name: "1ばん 見通しの悪い角（わかった）" })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByText("みぎの かどが みえにくいよ。")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "まえの きけん" })).toHaveAttribute("aria-disabled", "true")

    fireEvent.click(screen.getByRole("button", { name: "つぎの きけん" }))
    expect(screen.getByRole("button", { name: "2ばん 曲がってくる車（みつけた）" })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByText("くるまが まがって くるよ。")).toBeInTheDocument()

    // 写真のマーカーをタップしても、そのカードへ移る
    fireEvent.click(screen.getByRole("button", { name: "3ばん 水がたまる道（つぎは みつけよう）" }))
    expect(screen.getByText("みずが たまるよ。")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "つぎの きけん" })).toHaveAttribute("aria-disabled", "true")

    fireEvent.click(screen.getByRole("button", { name: /ぜんたいを みる/ }))
    expect(screen.getByRole("button", { name: "1ばんから みる" })).toBeInTheDocument()
  })

  it("moves focus to what replaced the pressed button (keyboard users do not lose their place)", () => {
    renderScreen()
    fireEvent.click(screen.getByRole("button", { name: "1ばんから みる" }))
    expect(document.activeElement?.tagName).toBe("H3")
    // 見出しはルビ(<rt>)入りなので、ルビの付かない並びで確かめる
    expect(document.activeElement?.textContent).toMatch(/見通し.*悪.*角/)

    // 端の「まえ」は押してもフォーカスを失わない(disabled にしない)
    const prev = screen.getByRole("button", { name: "まえの きけん" })
    prev.focus()
    fireEvent.click(prev)
    expect(document.activeElement).toBe(prev)

    fireEvent.click(screen.getByRole("button", { name: /ぜんたいを みる/ }))
    expect(document.activeElement?.textContent).toMatch(/ところが 3こ あったよ/)
  })

  it("shows parent details only when the switch is on, with honest wording about nearby accidents", () => {
    renderScreen()
    fireEvent.click(screen.getByRole("button", { name: "1ばんから みる" }))
    // ルビ(<rt>)が名前に入るので、ルビの付かない部分で探す
    const toggle = screen.getByRole("switch", { name: /くわしく/ })
    expect(toggle).toHaveAttribute("aria-checked", "false")
    expect(screen.queryByText("角の へいが 右から来る車を かくしている")).toBeNull()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute("aria-checked", "true")
    expect(screen.getByText("角の へいが 右から来る車を かくしている")).toBeInTheDocument()
    // 範囲(半径)と期間を必ず添え、写真の道の件数のように見せない
    const nearby = screen.getByText(/半径300m以内/)
    expect(nearby).toHaveTextContent("2021〜2025年の5年間")
    expect(nearby).toHaveTextContent("12件")
    expect(nearby).toHaveTextContent("この写真の道で起きたとは限りません")
    expect(screen.getByText(/AIの見立ては目安です/)).toBeInTheDocument()
  })

  it("does not let zero nearby accidents read as 'safe'", () => {
    const line = accidentLine({ ...accident, totalAccidents: 0, childInvolved: 0 })
    expect(line).toContain("記録された事故はありませんでした")
    expect(line).toContain("保証ではありません")
    expect(line).not.toContain("0件")
    expect(accidentLine({ ...accident, hasData: false })).toBeNull()
  })

  it("goes on to the result with the bottom button", () => {
    const onDone = renderScreen()
    fireEvent.click(screen.getByRole("button", { name: "けっかを みる" }))
    expect(onDone).toHaveBeenCalledTimes(1)
  })
})

describe("AnswerRevealScreen — あんぜん さがし", () => {
  it("shows safe points with 「どうして あんしん？」, no 'つぎに すること' and no parent switch", () => {
    const items = buildSafeRevealItems(
      [
        { id: "s0", type: "ガードレール", region: { x: 0, y: 0.7, w: 0.6, h: 0.2 }, whyGood: "くるまから まもって くれるよ。", safeKind: "guardrail" },
        { id: "s1", type: "カーブミラー", region: { x: 0.7, y: 0.1, w: 0.15, h: 0.2 }, whyGood: "かどの むこうが みえるよ。", safeKind: "curve_mirror" },
      ],
      [{ hazardId: "s0", understood: true }],
    )
    render(<AnswerRevealScreen imageUrl="x.jpg" items={items} variant="safe" accident={null} doneLabel="おわる" onDone={vi.fn()} />)
    expect(screen.getByRole("button", { name: "2ばん カーブミラー（つぎは みつけよう）" })).toBeInTheDocument()
    expect(
      screen.getByText((_, el) => el?.tagName === "H3" && /あんしんの くふうが 2こ あったよ/.test(el.textContent ?? "")),
    ).toBeInTheDocument()
    expect(screen.queryByRole("switch")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "1ばんから みる" }))
    expect(screen.getByText("どうして あんしん？")).toBeInTheDocument()
    expect(screen.getByText("くるまから まもって くれるよ。")).toBeInTheDocument()
    expect(screen.queryByText("つぎに すること")).toBeNull()
    expect(screen.getByRole("button", { name: "つぎの くふう" })).toBeInTheDocument()
  })
})

describe("おうちの人むけ: 道のようす・実際の道で確かめること", () => {
  const scene = { sidewalk: "none" as const, signal: false, detail: "住宅街のせまい直線の道。" }
  const items = buildRevealItems(hazards, [], [{ hazardId: "a", evidence: "左の塀で先が見えない", onSite: "子どもの目の高さで、左の道が見えるか確かめる" }])

  it("スイッチを入れたときだけ出し、確かめることはその危険のカードに出す", () => {
    render(<AnswerRevealScreen imageUrl="x.jpg" items={items} accident={accident} scene={scene} doneLabel="けっかを みる" onDone={vi.fn()} />)
    expect(screen.queryByText(/この道のようす/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("switch"))
    expect(screen.getByText("住宅街のせまい直線の道。歩道のない道です。この写真に信号機は写っていません。")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "1ばんから みる" }))
    expect(screen.getByText("実際の道で確かめること")).toBeInTheDocument()
    expect(screen.getByText("子どもの目の高さで、左の道が見えるか確かめる")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "つぎの きけん" }))
    expect(screen.queryByText("実際の道で確かめること")).not.toBeInTheDocument()
  })

  it("はっきりしないことは書かず、何も無ければ欄ごと出さない", () => {
    expect(sceneLine({ sidewalk: "unknown", signal: null, detail: null })).toBeNull()
    expect(sceneLine(null)).toBeNull()
    expect(sceneLine({ sidewalk: "separated", signal: null, detail: null })).toBe("車道と分かれた歩道があります。")
  })
})
