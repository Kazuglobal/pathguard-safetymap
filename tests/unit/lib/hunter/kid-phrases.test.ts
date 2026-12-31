import { describe, expect, it } from "vitest"

import { splitFurigana } from "@/lib/hunter/furigana"
import { KID_ACTION_BY_KIND, KID_DANGER_KINDS } from "@/lib/hunter/kid-copy"
import { placeWords, safeThing, whyDangerous, whyGood } from "@/lib/hunter/kid-phrases"
import { pickQuiz, QUIZ_BANK } from "@/lib/hunter/quiz-bank"
import { HUNTER_SAFE_KINDS } from "@/lib/hunter/safe-kinds"

const NEAR = { x: 0.1, y: 0.4, w: 0.3, h: 0.3 }
const FAR = { x: 0.7, y: 0.4, w: 0.1, h: 0.1 }
const uncovered = (text: string) => splitFurigana(text).filter((t) => !t.r && /[一-龯]/.test(t.t)).map((t) => t.t)

describe("場所のことばは座標から作る", () => {
  it.each([
    [{ x: 0.1, y: 0.7 }, NEAR, "左がわ"],
    [{ x: 0.9, y: 0.7 }, NEAR, "右がわ"],
    [{ x: 0.5, y: 0.7 }, NEAR, "前"],
    [{ x: 0.1, y: 0.4 }, FAR, "おくの 左がわ"],
    [{ x: 0.5, y: 0.4 }, FAR, "おく"],
    // 小さくても、写真の下のほう(足もと)なら「おく」とは言わない
    [{ x: 0.9, y: 0.9 }, FAR, "右がわ"],
  ])("%o → %s", (focus, region, words) => {
    expect(placeWords(focus, region)).toBe(words)
  })
})

describe("物の名前", () => {
  it("短いひらがな・カタカナと、ルビの付く漢字だけを使う", () => {
    expect(safeThing("たかい　へい ")).toBe("たかい へい")
    expect(safeThing("しろい 車")).toBe("しろい 車")
  })
  it("「たてもの」は使い、「へいの」のように途中で切れたことばは使わない", () => {
    expect(safeThing("おおきな たてもの")).toBe("おおきな たてもの")
    expect(safeThing("へいの")).toBeNull()
  })
  it.each(["", "black car", "へい1", "駐車場", "へいの かげ", "へいが", "とても ながい なまえの ものだよ", null, 3])("%s は使わない", (text) => {
    expect(safeThing(text)).toBeNull()
  })
  it("使えないときは、種類ごとの決まった名前にする", () => {
    expect(whyDangerous("blind_corner", { x: 0.1, y: 0.6 }, NEAR, "wall")).toBe("左がわの かべや たてもので、むこうが 見えないよ。車や 人が 出てくるかも。")
  })
})

describe("場所のことばは、どの文に入れても意味が変わらない", () => {
  it("「前は」(むかしは、とも読める)と「ここは 歩道が ない」は使わない", () => {
    for (const kind of KID_DANGER_KINDS) {
      const text = whyDangerous(kind, { x: 0.5, y: 0.7 }, NEAR, null)
      expect(text, kind).not.toMatch(/前は|ここは/)
      expect(text, kind).toContain("前")
    }
    expect(whyDangerous("no_sidewalk", { x: 0.5, y: 0.7 }, NEAR, null)).toBe("前の 道は 歩道が ないよ。車が すぐ 近くを とおるよ。")
  })
})

describe("子どもに見せる文は、どの種類でも読める", () => {
  const places = [[{ x: 0.1, y: 0.4 }, FAR], [{ x: 0.5, y: 0.7 }, NEAR], [{ x: 0.9, y: 0.7 }, NEAR]] as const
  it("理由・行動・安全の工夫・クイズの漢字に、すべてルビが付く。英字は無い", () => {
    const texts = KID_DANGER_KINDS.flatMap((kind) => [
      ...places.map(([f, r]) => whyDangerous(kind, f, r, "たかい へい")),
      KID_ACTION_BY_KIND[kind],
      ...QUIZ_BANK[kind].flatMap((q) => [q.question, ...q.choices, q.explanation]),
    ]).concat(HUNTER_SAFE_KINDS.flatMap((kind) => places.map(([f, r]) => whyGood(kind, f, r))))
    for (const text of texts) {
      expect(uncovered(text), text).toEqual([])
      expect(text).not.toMatch(/[A-Za-z]/)
    }
  })
  it("「安全」を約束しない", () => {
    for (const kind of HUNTER_SAFE_KINDS) expect(whyGood(kind, { x: 0.1, y: 0.7 }, NEAR)).not.toMatch(/わたれば|ぜったい|安全だよ|あんぜんだよ/)
  })
})

describe("クイズの問題", () => {
  it("どの種類にも 2 問あり、4 択で、選択肢は重ならず短い", () => {
    for (const kind of KID_DANGER_KINDS) {
      expect(QUIZ_BANK[kind]).toHaveLength(2)
      expect(QUIZ_BANK[kind][0].question).not.toBe(QUIZ_BANK[kind][1].question)
      for (const quiz of QUIZ_BANK[kind]) {
        expect(new Set(quiz.choices).size).toBe(4)
        for (const choice of quiz.choices) expect(choice.length).toBeLessThanOrEqual(26)
        // 不自然な誤答(目をつぶる)は、考えずに外せてしまうので入れない
        expect(quiz.choices.join()).not.toMatch(/目を.?つぶ|目を.?とじ/)
      }
    }
  })
  it("同じ写真に同じ種類が 2 つあるときは、別の問題になる", () => {
    expect(pickQuiz("blind_corner", "session", 0).question).not.toBe(pickQuiz("blind_corner", "session", 1).question)
    expect(pickQuiz("blind_corner", "session", 0)).toBe(pickQuiz("blind_corner", "session", 0))
  })
})
