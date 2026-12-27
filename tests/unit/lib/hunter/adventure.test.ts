// @vitest-environment node
import { describe, expect, it } from "vitest"
import { existsSync } from "node:fs"
import { skills, stages, movie } from "@/lib/hunter/adventure/stages"
import {
  contains,
  correct,
  mastery,
  mergeBook,
  newBook,
  nextStage,
  parseBook,
  parseShelf,
  photoThemes,
  record,
  cards,
  type Attempt,
} from "@/lib/hunter/adventure/progress"

function hit(id: number, hint = false): Attempt {
  const [x, y, w, h] = stages[id - 1].region
  return { id, x: x + w / 2, y: y + h / 2, hint, prediction: 0, action: 0 }
}

describe("9つの冒険", () => {
  it("ships two clips and three matching stills per scene", () => {
    expect(stages).toHaveLength(9)
    stages.forEach((s, i) => {
      expect([s.id, s.skill]).toEqual([i + 1, Math.floor(i / 3)])
      expect(s.options).toHaveLength(3)
      expect(s.predict).toHaveLength(3)
      for (const key of ["start", "stop", "above", "walk", "look"] as const)
        expect(existsSync("public" + movie(s.id, key))).toBe(true)
      expect(correct(hit(s.id))).toBe(true)
      expect(contains(s, 0, 0)).toBe(false)
    })
  })
  it("keeps a card for assisted play, and awards skill only on a different road", () => {
    const a = record(newBook(0), hit(1, true))
    expect(cards(a)).toEqual([1])
    expect(mastery(record(a, hit(1)))).toEqual([0, 0, 0])
    const b = record(a, hit(2))
    expect(mastery(b)).toEqual([1, 0, 0])
    expect(b.pin).toBe(0)
    expect(record(b, hit(2))).toBe(b)
    expect(mastery(record(b, hit(1)))).toEqual([2, 0, 0])
    expect(mastery(record(a, hit(4)))).toEqual([0, 0, 0])
    expect(mastery(record(a, { ...hit(2), action: 1 }))).toEqual([0, 0, 0])
  })
  it("keeps all topics attainable after completing every stage with hints", () => {
    const assisted = stages.reduce((book, s) => record(book, hit(s.id, true)), newBook(0))
    expect(mastery(assisted)).toEqual([0, 0, 0])
    const learned = stages.reduce((book, s) => record(book, hit(s.id)), assisted)
    expect(mastery(learned)).toEqual([2, 2, 2])
    expect(parseBook(learned)).toEqual(learned)
    expect(cards(learned)).toHaveLength(9)
  })
  it("rechecks 9,000 deterministic input combinations including retries", () => {
    for (const stage of stages) {
      const practice = stage.id % 3 === 1 ? stage.id + 1 : stage.id - 1
      const before = record(newBook(0), hit(practice, true))
      for (let i = 0; i < 1000; i++) {
        const a = {
          ...hit(stage.id, i % 2 === 0),
          prediction: Math.floor(i / 2) % 3,
          action: Math.floor(i / 6) % 3,
        }
        if (i % 5 === 0) a.x = a.y = 0
        const after = record(before, a)
        const expected = Number(
          i % 5 !== 0 &&
            !a.hint &&
            (a.prediction === 0 || (a.prediction === 1 && stage.secondPrediction === true)) &&
            !a.action,
        )
        if (mastery(after)[stage.skill] !== expected || record(after, a) !== after)
          throw Error(`unexpected growth: stage ${stage.id}, input ${i}`)
      }
    }
  })
  it("merges collections without awarding growth for unrelated first plays", () => {
    const one = record(newBook(0), hit(1))
    const two = record(newBook(1), hit(2))
    const result = mergeBook(one, two)
    expect(cards(result)).toEqual([1, 2])
    expect(mastery(result)).toEqual([0, 0, 0])
    const both = record(two, hit(1))
    expect(mastery(mergeBook(result, both))).toEqual([1, 0, 0])
    expect(mergeBook(both, both)).toEqual(both)
  })
  it("accepts uncertainty at the park and still requires a safe action", () => {
    expect(correct({ ...hit(3), prediction: 1 })).toBe(true)
    expect(correct({ ...hit(3), prediction: 1, action: 2 })).toBe(false)
    expect(correct({ ...hit(3), prediction: 2 })).toBe(false)
  })
  it("never loops past new cards even if some themes need practice", () => {
    let book = newBook(0)
    for (let n = 1; n <= 9; n++) {
      const stage = nextStage(book)
      book = record(book, hit(stage.id, stage.skill === 0))
      expect(cards(book)).toHaveLength(n)
    }
  })
  it("keeps the higher mastery and the union of cards when notebooks overlap", () => {
    const a = [1, 2].reduce((b, id) => record(b, hit(id)), newBook(0))
    const b = [2, 4, 5].reduce((b, id) => record(b, hit(id)), newBook(1))
    for (const merged of [mergeBook(a, b), mergeBook(b, a)]) {
      expect(cards(merged).sort()).toEqual([1, 2, 4, 5])
      expect(mastery(merged)).toEqual([1, 1, 0])
      expect(parseBook(merged)).toEqual(merged)
      expect(mergeBook(merged, merged)).toEqual(merged)
    }
  })
  it("checks record bounds and does not retain arbitrary fields", () => {
    const b = record(newBook(0), hit(1))
    expect(parseBook({ ...b, photo: "never store", score: 100 })).toEqual(b)
    expect(parseBook({ ...b, pin: 1 })).toBeNull()
    expect(parseBook({ ...b, records: [{ ...hit(1), x: -1 }] })).toBeNull()
    expect(parseBook({ ...b, records: [{ ...hit(1), id: 10 }] })).toBeNull()
    expect(parseShelf({ current: b.id, books: [b, b] })).toBeNull()
  })
  it("prioritises unlearned relevant scenes independently of detection order", () => {
    const book = record(record(newBook(0), hit(1)), hit(2))
    const hazards = [{ kind: "parked_car_shadow" }, { kind: "turning_car" }, { kind: "other" }]
    expect(photoThemes(hazards)).toEqual(photoThemes(hazards.reverse()))
    expect(nextStage(book, undefined, photoThemes(hazards)).id).toBe(4)
    expect(photoThemes([{ kind: "other" }, {}])).toEqual([])
    expect(photoThemes([{ kind: "narrow_sidewalk" }])).toEqual([2])
  })

  it("車の出入口や歩道のない道だけの写真でも、似た道の練習につながる", () => {
    const themeOf = (kind: string) => photoThemes([{ kind }]).map((theme) => skills[theme])
    expect(themeOf("driveway")).toEqual(["くるまの うごき"])
    expect(themeOf("railway_crossing")).toEqual(["くるまの うごき"])
    for (const kind of ["no_sidewalk", "open_ditch", "construction"]) expect(themeOf(kind)).toEqual(["あるく みち"])
    // 似た練習の無い種類は、テーマを付けない
    for (const kind of ["flood_dip", "falling_object", "other", "まだ無い種類", "toString"]) expect(themeOf(kind)).toEqual([])
  })
})
