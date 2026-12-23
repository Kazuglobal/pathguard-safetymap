// @vitest-environment node
import { describe, expect, it } from "vitest"

import { wrapText } from "@/components/lp/six/card-drawing"
import { ADULT_EYE_CM, CHILD_EYE_CM, downOf, eyeLayout, eyeTransforms } from "@/lib/lp-eye-level"
import { DEFAULT_GRADE, GRADES, gradeOf, gradeTransforms, isGradeKey, roofAboveHedge, sightOf } from "@/lib/lp-kid"
import { clockText, sunElevation, sunTimes } from "@/lib/sun"

const TOKYO = { latitude: 35.6581, longitude: 139.7414 }
const NAHA = { latitude: 26.2124, longitude: 127.6809 }
const at = (day: string) => new Date(`${day}T12:00:00+09:00`)
const minutes = (clock: string) => { const [hour, minute] = clock.split(":").map(Number); return hour * 60 + minute }

describe("日の出・日の入り", () => {
  // 国立天文台「各地のこよみ」の東京の値
  it.each([
    ["2026-12-23", "6:47", "16:32"],
    ["2026-06-21", "4:25", "19:00"],
    ["2026-03-20", "5:45", "17:53"],
  ])("東京の %s は、暦と2分以内", (day, sunrise, sunset) => {
    const times = sunTimes(at(day), TOKYO)
    expect(Math.abs(times.sunrise - minutes(sunrise))).toBeLessThanOrEqual(2)
    expect(Math.abs(times.sunset - minutes(sunset))).toBeLessThanOrEqual(2)
  })

  it("日本時間の同じ日なら、朝でも夜でも同じ値になる", () => {
    const early = sunTimes(new Date("2026-12-23T00:10:00+09:00"), TOKYO)
    const late = sunTimes(new Date("2026-12-23T23:50:00+09:00"), TOKYO)
    expect(early).toEqual(late)
  })

  it("那覇は東京より1時間ほど遅く沈み、太陽は日の出と日の入りで地平線にある", () => {
    const tokyo = sunTimes(at("2026-12-23"), TOKYO)
    const naha = sunTimes(at("2026-12-23"), NAHA)
    expect(naha.sunset - tokyo.sunset).toBeGreaterThan(60)
    expect(sunElevation(at("2026-12-23"), tokyo.sunset, TOKYO)).toBeCloseTo(-0.83, 1)
    expect(sunElevation(at("2026-12-23"), 12 * 60, TOKYO)).toBeGreaterThan(30)
    expect(sunElevation(at("2026-12-23"), 0, TOKYO)).toBeLessThan(-60)
  })

  it("時刻を「16:05」の形にする", () => {
    expect([clockText(965.2), clockText(59.6)]).toEqual(["16:05", "1:00"])
  })
})

describe("学年ごとの目の高さ", () => {
  it("令和7年度の全国平均の身長から11cmを引いた値で、低い順に並ぶ", () => {
    expect(GRADES.map(({ label, height, eye }) => [label, height, eye])).toEqual([
      ["年長", 110, 99], ["1年生", 116, 105], ["2年生", 122, 111], ["3年生", 128, 117],
      ["4年生", 134, 123], ["5年生", 140, 129], ["6年生", 147, 136], ["大人", null, 150],
    ])
  })

  it("1年生と大人は、最初の体験と同じ高さ・同じ絵になる", () => {
    const layout = eyeLayout(1440, 900)
    expect([gradeOf(DEFAULT_GRADE).eye, gradeOf("adult").eye]).toEqual([CHILD_EYE_CM, ADULT_EYE_CM])
    expect(gradeTransforms(layout, CHILD_EYE_CM)).toEqual(eyeTransforms(layout, { crouch: 1, lean: 0, carX: 0.345, walk: 0 }))
    expect(gradeTransforms(layout, ADULT_EYE_CM).hedge).toBe(eyeTransforms(layout, { crouch: 0, lean: 0, carX: 0.345, walk: 0 }).hedge)
  })

  it("3年生までは車が隠れ、4年生で屋根がのぞき、大人にははっきり見える", () => {
    expect(GRADES.map((grade) => sightOf(grade.eye))).toEqual(["hidden", "hidden", "hidden", "hidden", "edge", "roof", "roof", "clear"])
    const seen = GRADES.map((grade) => roofAboveHedge(eyeLayout(390, 700), grade.eye))
    expect([...seen].sort((a, b) => a - b)).toEqual(seen)
  })

  it("年長の目の高さまで下げても、道の写真の端が見えない", () => {
    for (const [width, height] of [[1440, 774], [1920, 860], [390, 692], [320, 525], [820, 968]] as const) {
      const layout = eyeLayout(width, height)
      const shift = -Number(/, (-?[\d.]+)px, 0\)/.exec(gradeTransforms(layout, 99).road)?.[1])
      expect(downOf(99)).toBeGreaterThan(1)
      expect(layout.offsetY + layout.height - shift, `${width}x${height}`).toBeGreaterThanOrEqual(height)
    }
  })

  it("保存されていた値が学年かどうかを見分ける", () => {
    expect([isGradeKey("4"), isGradeKey("adult"), isGradeKey("7"), isGradeKey(null)]).toEqual([true, true, false, false])
  })
})

describe("カードの文の折り返し", () => {
  const fits = (max: number) => (line: string) => line.length <= max

  it("入る長さで折り、句読点や閉じかっこを行の頭に置かない", () => {
    expect(wrapText("あいうえお", fits(3))).toEqual(["あいう", "えお"])
    expect(wrapText("「先が見えない角はどこ？」", fits(11))).toEqual(["「先が見えない角はどこ？", "」"])
    expect(wrapText("止まる、見る", fits(3))).toEqual(["止まる、", "見る"])
    expect(wrapText("", fits(3))).toEqual([])
  })
})
