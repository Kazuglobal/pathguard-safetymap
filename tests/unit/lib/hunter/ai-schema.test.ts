import { describe, expect, it } from "vitest"

import { salvageRegionScale, validateHunterResponse, validateReviewResponse } from "@/lib/hunter/ai-schema"

function rawPoint(overrides: Record<string, unknown> = {}) {
  return {
    kind: "blind_corner",
    kidType: "見通しの悪い角",
    region: { x: 0.4, y: 0.5, w: 0.2, h: 0.2 },
    severity: "high",
    confidence: 0.8,
    whyDangerous: "曲がってくる車から見えにくいよ",
    safeAction: "止まって左右を見よう",
    accidentLink: "出会い頭",
    quiz: {
      kind: "choice",
      question: "見通しの悪い角ではどうする？",
      choices: ["止まって左右を見る", "走ってぬける", "車は来ないと決める", "スマホを見る"],
      explanation: "止まれば気づけるよ",
    },
    ...overrides,
  }
}

describe("salvageRegionScale", () => {
  it("0〜1 の正当な region は変換しない(境界値 1.0 も素通し)", () => {
    const point = rawPoint({ region: { x: 1.0, y: 0.5, w: 1.0, h: 0.2 } })
    expect(salvageRegionScale(point)).toBe(point)
  })

  it("0〜1000 スケールの region は 4値すべて 1000 で割って差し替える", () => {
    const point = rawPoint({ region: { x: 400, y: 520, w: 180, h: 200 } })
    const out = salvageRegionScale(point) as { region: { x: number; y: number; w: number; h: number } }
    expect(out.region).toEqual({ x: 0.4, y: 0.52, w: 0.18, h: 0.2 })
  })

  it("0〜100 の百分率 region は 100 で割って差し替える", () => {
    const point = rawPoint({ region: { x: 40, y: 52, w: 18, h: 20 } })
    const out = salvageRegionScale(point) as { region: { x: number; y: number; w: number; h: number } }
    expect(out.region).toEqual({ x: 0.4, y: 0.52, w: 0.18, h: 0.2 })
  })

  it("正規化値と0〜1000値が混在するときはスケール値だけを変換する", () => {
    const point = rawPoint({ region: { x: 0.4, y: 0.52, w: 180, h: 200 } })
    const out = salvageRegionScale(point) as { region: { x: number; y: number; w: number; h: number } }
    expect(out.region).toEqual({ x: 0.4, y: 0.52, w: 0.18, h: 0.2 })
  })

  it("単独の外れ値や1000超の値はスケールを推測せず素通しする", () => {
    const singleOutlier = rawPoint({ region: { x: 1.6, y: 0.5, w: 0.2, h: 0.2 } })
    const beyondKnownScale = rawPoint({ region: { x: 1200, y: 520, w: 180, h: 200 } })
    expect(salvageRegionScale(singleOutlier)).toBe(singleOutlier)
    expect(salvageRegionScale(beyondKnownScale)).toBe(beyondKnownScale)
  })

  it("文字列座標も数値化して変換する", () => {
    const point = rawPoint({ region: { x: "400", y: "520", w: "180", h: "200" } })
    const out = salvageRegionScale(point) as { region: { x: number } }
    expect(out.region.x).toBeCloseTo(0.4, 5)
  })

  it("region 欠落・非オブジェクト・数値化不能は素通しする", () => {
    const noRegion = rawPoint({ region: undefined })
    expect(salvageRegionScale(noRegion)).toBe(noRegion)
    expect(salvageRegionScale(null)).toBe(null)
    expect(salvageRegionScale("x")).toBe("x")
    const nanRegion = rawPoint({ region: { x: "abc", y: 500, w: 100, h: 100 } })
    expect(salvageRegionScale(nanRegion)).toBe(nanRegion)
  })

  it("入力オブジェクトを破壊しない(新オブジェクトを返す)", () => {
    const region = { x: 400, y: 520, w: 180, h: 200 }
    const point = rawPoint({ region })
    const out = salvageRegionScale(point)
    expect(out).not.toBe(point)
    expect(region.x).toBe(400) // 元は不変
  })
})

describe("validateHunterResponse", () => {
  it("salvages 0〜1000 scale regions instead of dropping every point", () => {
    const r = validateHunterResponse({
      dangerPoints: [rawPoint({ region: { x: 400, y: 520, w: 180, h: 200 } })],
    })
    expect(r.dangerPoints).toHaveLength(1)
    expect(r.dangerPoints[0].region).toEqual({ x: 0.4, y: 0.52, w: 0.18, h: 0.2 })
  })

  it("keeps string evidence, absorbs non-string evidence, and keeps the point either way", () => {
    const r = validateHunterResponse({
      dangerPoints: [
        rawPoint({ evidence: "角の へいが 車を かくす" }),
        rawPoint({ evidence: 12345, kind: "popout_spot" }),
        rawPoint({ kind: "flood_dip" }), // evidence 欠落
      ],
    })
    expect(r.dangerPoints).toHaveLength(3)
    expect(r.dangerPoints[0].evidence).toBe("角の へいが 車を かくす")
    expect(r.dangerPoints[1].evidence).toBeUndefined()
    expect(r.dangerPoints[2].evidence).toBeUndefined()
  })
  it("accepts a well-formed response", () => {
    const r = validateHunterResponse({
      version: "hunter-1",
      imageUsable: true,
      dangerPoints: [rawPoint()],
      noHazardFollow: null,
    })
    expect(r.imageUsable).toBe(true)
    expect(r.dangerPoints).toHaveLength(1)
    expect(r.dangerPoints[0].kind).toBe("blind_corner")
    // AI が勝手に書いた子ども向けの文・クイズは、入口で捨てる
    for (const key of ["whyDangerous", "safeAction", "quiz", "kidType"]) expect(r.dangerPoints[0]).not.toHaveProperty(key)
  })

  it("drops only points whose region cannot be recovered (quiz breakage is salvaged)", () => {
    const r = validateHunterResponse({
      dangerPoints: [
        rawPoint(),
        rawPoint({ region: undefined }), // broken beyond repair: no tap target -> dropped
        rawPoint({ quiz: undefined }), // extra fields are ignored either way
        rawPoint({ kind: "popout_spot" }),
      ],
    })
    expect(r.dangerPoints).toHaveLength(3)
    expect(r.dangerPoints.map((p) => p.kind)).toEqual(["blind_corner", "blind_corner", "popout_spot"])
  })

  it("coerces an unknown kind to 'other'", () => {
    const r = validateHunterResponse({ dangerPoints: [rawPoint({ kind: "ufo_landing" })] })
    expect(r.dangerPoints).toHaveLength(1)
    expect(r.dangerPoints[0].kind).toBe("other")
  })

  it("coerces an uppercase / padded severity instead of dropping the point", () => {
    const r = validateHunterResponse({
      dangerPoints: [rawPoint({ severity: "High" }), rawPoint({ kind: "flood_dip", severity: " LOW " })],
    })
    expect(r.dangerPoints).toHaveLength(2)
    expect(r.dangerPoints[0].severity).toBe("high")
    expect(r.dangerPoints[1].severity).toBe("low")
  })

  it("nulls an out-of-enum severity but keeps the point (sanitize fills from kind)", () => {
    const r = validateHunterResponse({ dangerPoints: [rawPoint({ severity: "critical" })] })
    expect(r.dangerPoints).toHaveLength(1)
    expect(r.dangerPoints[0].severity).toBeUndefined()
  })

  it("does not let a stringy imageUsable collapse the danger points", () => {
    const r = validateHunterResponse({
      imageUsable: "true", // 文字列。旧実装ではトップ検証が全滅し dangerPoints=[] になっていた
      dangerPoints: [rawPoint(), rawPoint({ kind: "popout_spot" })],
    })
    expect(r.imageUsable).toBe(true)
    expect(r.dangerPoints).toHaveLength(2)
  })

  it("honors a stringy imageUsable=false", () => {
    const r = validateHunterResponse({ imageUsable: "false", dangerPoints: [rawPoint()] })
    expect(r.imageUsable).toBe(false)
  })

  it("ignores a mistyped version field without dropping the danger points", () => {
    const r = validateHunterResponse({ version: 1, dangerPoints: [rawPoint()] })
    expect(r.dangerPoints).toHaveLength(1)
  })

  it("distinguishes imageUsable=false", () => {
    const r = validateHunterResponse({ imageUsable: false, dangerPoints: [] })
    expect(r.imageUsable).toBe(false)
  })

  it("defaults imageUsable to true when absent (does not falsely mark unusable)", () => {
    expect(validateHunterResponse({ dangerPoints: [] }).imageUsable).toBe(true)
  })

  it("returns an empty, usable result for non-object input", () => {
    const r = validateHunterResponse(42)
    expect(r.imageUsable).toBe(true)
    expect(r.dangerPoints).toEqual([])
  })

  it("carries noHazardFollow when present", () => {
    const r = validateHunterResponse({ dangerPoints: [], noHazardFollow: "あんしんだね" })
    expect(r.noHazardFollow).toBe("あんしんだね")
  })
})

describe("道のようす(scene)", () => {
  const read = (scene: unknown) => validateHunterResponse({ dangerPoints: [], scene }).scene
  it("読めるものだけ残し、分からないものは「はっきりしない」にする", () => {
    expect(read({ sidewalk: "none", signal: "true", detail: "歩道が無い" })).toEqual({ sidewalk: "none", signal: true, detail: "歩道が無い" })
    expect(read({ sidewalk: "広い", signal: "?", detail: 3 })).toEqual({ sidewalk: "unknown", signal: null, detail: undefined })
    expect(read(undefined)).toBeNull()
    expect(read("x")).toBeNull()
  })
  it("scene が壊れていても、危険の候補は巻き添えにしない", () => {
    expect(validateHunterResponse({ scene: [1], dangerPoints: [rawPoint()] }).dangerPoints).toHaveLength(1)
  })
})

describe("validateReviewResponse (見直し)", () => {
  it("番号と keep が読めるものだけ残し、同じ番号は最初の 1 件を使う", () => {
    const points = validateReviewResponse({
      points: [{ id: "1", keep: "true", kind: "driveway" }, { id: 1, keep: false }, { id: 2 }, { keep: true }, { id: 3, keep: false, check: "見まちがい" }],
    })!
    expect(points.map((p) => [p.id, p.keep])).toEqual([[1, true], [3, false]])
    expect(points[0].kind).toBe("driveway")
  })
  it("知らない種類・壊れた位置は undefined(1 回目の値を使う)。知らない種類を other にはしない", () => {
    const [p] = validateReviewResponse({ points: [{ id: 1, keep: true, kind: "ufo", focus: "?", severity: "HIGH" }] })!
    expect(p.kind).toBeUndefined()
    expect(p.focus).toBeUndefined()
    expect(p.severity).toBe("high")
  })
  it("focus は Gemini なら [y, x] の 0〜1000、Claude なら見せた画像ごとのピクセルで読む", () => {
    expect(validateReviewResponse({ points: [{ id: 1, keep: true, focus: [250, 500] }] })![0].focus).toEqual({ x: 0.5, y: 0.25 })
    const claude = validateReviewResponse(
      { points: [{ id: 1, keep: true, focus: [400, 150] }, { id: 2, keep: true, focus: [400, 150] }] },
      { pixelSize: { width: 1600, height: 1200 }, cropSizes: [{ width: 800, height: 600 }, null] },
    )!
    expect(claude[0].focus).toEqual({ x: 0.5, y: 0.25 })
    expect(claude[1].focus).toEqual({ x: 0.25, y: 0.125 })
  })
  it("拡大画像の外を指すピクセル座標は、角へ寄せずに捨てる(1 枚目の座標で答えたとき、正しい点がずれるのを防ぐ)", () => {
    const [p] = validateReviewResponse(
      { points: [{ id: 1, keep: true, focus: [763, 1239] }] },
      { pixelSize: { width: 1659, height: 2212 }, cropSizes: [{ width: 431, height: 575 }] },
    )!
    expect(p.keep).toBe(true)
    expect(p.focus).toBeUndefined()
  })
  it("points が無ければ null(見直しの失敗)。空の配列は「全部落とした」ではなく 0 件として返す", () => {
    expect(validateReviewResponse({})).toBeNull()
    expect(validateReviewResponse(null)).toBeNull()
    expect(validateReviewResponse({ points: [] })).toEqual([])
  })
})
