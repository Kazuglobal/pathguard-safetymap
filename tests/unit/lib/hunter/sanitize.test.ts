import { describe, expect, it } from "vitest"

import type { RawDangerPoint, RawSafePoint } from "@/lib/hunter/ai-schema"
import {
  DISPLAY_CONF_MIN,
  MAX_HAZARDS,
  MAX_SAFE_POINTS,
  MAX_AREA,
  MIN_REGION,
  sanitizeDangerPoints,
  sanitizeSafePoints,
  sanitizeScene,
  selectCandidates,
} from "@/lib/hunter/sanitize"
import { KID_ACTION_BY_KIND, KID_LABEL_BY_KIND, SAFE_POINT_LABEL } from "@/lib/hunter/kid-copy"
import { QUIZ_BANK } from "@/lib/hunter/quiz-bank"

function point(overrides: Partial<RawDangerPoint> = {}): RawDangerPoint {
  return {
    kind: "blind_corner",
    region: { x: 0.4, y: 0.4, w: 0.2, h: 0.2 },
    severity: "high",
    confidence: 0.8,
    accidentLink: "出会い頭",
    ...overrides,
  }
}

const opt = { sessionId: "s1" }

describe("sanitizeDangerPoints — 的外れ正解の構造排除", () => {
  it("excludes a full-screen region (area too large)", () => {
    const { hazards } = sanitizeDangerPoints(
      [point({ region: { x: 0, y: 0, w: 1, h: 1 } })],
      opt,
    )
    expect(hazards).toHaveLength(0)
  })

  it("excludes a broad region that would make unrelated taps count", () => {
    const { hazards } = sanitizeDangerPoints(
      [point({ region: { x: 0.1, y: 0.2, w: 0.6, h: 0.5 } })], // area 0.30
      opt,
    )
    expect(hazards).toHaveLength(0)
  })

  it("keeps a broad region when the AI also pointed at one spot, shrunk around that spot", () => {
    const focus = { x: 0.2, y: 0.8 }
    const { hazards } = sanitizeDangerPoints(
      [point({ kind: "flood_dip", region: { x: 0.05, y: 0.55, w: 0.9, h: 0.4 }, focus })], // area 0.36
      opt,
    )
    expect(hazards).toHaveLength(1)
    const { region, hitRegion, focusPoint } = hazards[0]
    expect(region.w * region.h).toBeCloseTo(MAX_AREA, 5)
    expect(region.w / region.h).toBeCloseTo(0.9 / 0.4, 5)
    expect(region.x).toBeGreaterThanOrEqual(0.05 - 1e-9)
    expect(region.y + region.h).toBeLessThanOrEqual(0.95 + 1e-9)
    expect(focusPoint).toEqual(focus)
    // 採点は今までどおり focus のまわりの小さい枠だけ(適当に押しても当たらない)
    expect(hitRegion!.w * hitRegion!.h).toBeLessThanOrEqual(0.05 + 1e-9)
  })

  it("still drops a near full-screen region even with a focus", () => {
    const { hazards } = sanitizeDangerPoints(
      [point({ region: { x: 0, y: 0, w: 1, h: 0.95 }, focus: { x: 0.5, y: 0.5 } })],
      opt,
    )
    expect(hazards).toHaveLength(0)
  })

  it("excludes a tiny region (area too small)", () => {
    const { hazards } = sanitizeDangerPoints(
      [point({ region: { x: 0.4, y: 0.4, w: 0.05, h: 0.05 } })],
      opt,
    )
    expect(hazards).toHaveLength(0)
  })

  it("excludes points below the display confidence threshold", () => {
    const { hazards } = sanitizeDangerPoints(
      [point({ confidence: DISPLAY_CONF_MIN - 0.01 })],
      opt,
    )
    expect(hazards).toHaveLength(0)
  })

  it("merges IoU-overlapping points, keeping the higher severity×confidence", () => {
    const { hazards } = sanitizeDangerPoints(
      [
        point({ kind: "narrow_sidewalk", severity: "low", confidence: 0.9, region: { x: 0.42, y: 0.42, w: 0.2, h: 0.2 } }),
        point({ kind: "blind_corner", severity: "high", confidence: 0.9, region: { x: 0.4, y: 0.4, w: 0.2, h: 0.2 } }),
      ],
      opt,
    )
    expect(hazards).toHaveLength(1)
    expect(hazards[0].kind).toBe("blind_corner")
  })

  it("ranks by severity×confidence descending", () => {
    const { hazards } = sanitizeDangerPoints(
      [
        point({ kind: "narrow_sidewalk", severity: "low", confidence: 0.6, region: { x: 0.05, y: 0.05, w: 0.18, h: 0.18 } }),
        point({ kind: "blind_corner", severity: "high", confidence: 0.9, region: { x: 0.5, y: 0.5, w: 0.18, h: 0.18 } }),
        point({ kind: "parked_car_shadow", severity: "medium", confidence: 0.7, region: { x: 0.05, y: 0.6, w: 0.18, h: 0.18 } }),
      ],
      opt,
    )
    expect(hazards.map((h) => h.kind)).toEqual([
      "blind_corner",
      "parked_car_shadow",
      "narrow_sidewalk",
    ])
  })

  it("caps the number of hazards at MAX_HAZARDS", () => {
    const many: RawDangerPoint[] = Array.from({ length: 8 }, (_, i) =>
      point({ region: { x: (i % 4) * 0.24, y: Math.floor(i / 4) * 0.4, w: 0.18, h: 0.18 } }),
    )
    const { hazards } = sanitizeDangerPoints(many, opt)
    expect(hazards.length).toBeLessThanOrEqual(MAX_HAZARDS)
    expect(hazards).toHaveLength(MAX_HAZARDS)
  })

  it("expands a small region to the minimum size and clamps to the unit square", () => {
    const { hazards } = sanitizeDangerPoints(
      [point({ region: { x: 0.0, y: 0.0, w: 0.08, h: 0.08 } })],
      opt,
    )
    expect(hazards).toHaveLength(1)
    expect(hazards[0].region.w).toBeCloseTo(MIN_REGION, 5)
    expect(hazards[0].region.h).toBeCloseTo(MIN_REGION, 5)
    expect(hazards[0].region.x).toBeGreaterThanOrEqual(0)
    expect(hazards[0].region.y).toBeGreaterThanOrEqual(0)
    expect(hazards[0].region.x + hazards[0].region.w).toBeLessThanOrEqual(1.0001)
  })

  it("normalizes the display type from kind (ignores AI free-text kidType)", () => {
    const { hazards } = sanitizeDangerPoints(
      [point({ kind: "turning_car", kidType: "へんなラベル" })],
      opt,
    )
    expect(hazards[0].type).toBe(KID_LABEL_BY_KIND.turning_car)
  })

  it("builds the kid copy from the marker position and verified words only", () => {
    const { hazards } = sanitizeDangerPoints(
      [point({ kind: "popout_spot", region: { x: 0.7, y: 0.5, w: 0.2, h: 0.3 }, focus: { x: 0.8, y: 0.6 }, thing: "くろい くるま" })],
      opt,
    )
    expect(hazards[0].kidExplanation).toBe("右がわの くろい くるまの かげから、人や 自転車が 飛び出してくるかも。")
    expect(hazards[0].safeAction).toBe(KID_ACTION_BY_KIND.popout_spot)
  })

  it("assigns stable sequential ids", () => {
    const { hazards } = sanitizeDangerPoints(
      [
        point({ region: { x: 0.05, y: 0.05, w: 0.18, h: 0.18 } }),
        point({ region: { x: 0.5, y: 0.5, w: 0.18, h: 0.18 } }),
      ],
      { sessionId: "abc" },
    )
    expect(hazards.map((h) => h.id)).toEqual(["abc-0", "abc-1"])
  })

  it("returns a verified quiz, notes and the source index in the same order as the hazards", () => {
    const { hazards, quizzes, notes, sources } = sanitizeDangerPoints(
      [
        point({ kind: "flood_dip", severity: "low", evidence: "水たまりがある", region: { x: 0.05, y: 0.75, w: 0.18, h: 0.18 } }),
        point({ evidence: "塀で先が見えない", region: { x: 0.5, y: 0.5, w: 0.18, h: 0.18 } }),
        point({ evidence: "the wall hides the road", region: { x: 0.05, y: 0.05, w: 0.18, h: 0.18 }, confidence: 0.7 }),
      ],
      opt,
    )
    expect(hazards.map((h) => h.kind)).toEqual(["blind_corner", "blind_corner", "flood_dip"])
    expect(sources).toEqual([1, 2, 0])
    expect(notes.map((n) => n.evidence)).toEqual(["塀で先が見えない", null, "水たまりがある"])
    expect(quizzes.every((q, i) => QUIZ_BANK[hazards[i].kind!].includes(q))).toBe(true)
    expect(quizzes[0]).not.toBe(quizzes[1]) // 同じ種類が 2 つでも、同じ問題は続けない
  })

  it("falls back to default severity from kind when missing", () => {
    const { hazards } = sanitizeDangerPoints(
      [point({ kind: "flood_dip", severity: undefined })],
      opt,
    )
    expect(hazards[0].severity).toBe("low")
  })

  it("routes accidentLink through the kid-safe whitelist (never raw AI text)", () => {
    const { hazards } = sanitizeDangerPoints([point({ accidentLink: "出会い頭" })], opt)
    expect(hazards[0].accidentLink).toBe("角での出会い頭")
  })

  it("maps unmatched/garbage accidentLink text to the generic kid-safe fallback", () => {
    const { hazards } = sanitizeDangerPoints(
      [point({ accidentLink: "some unexpected freeform english text" })],
      opt,
    )
    expect(hazards[0].accidentLink).toBe("交通事故")
    expect(hazards[0].accidentLink).not.toMatch(/[A-Za-z]/)
  })

  it("keeps accidentLink null when the AI omits it", () => {
    const { hazards } = sanitizeDangerPoints([point({ accidentLink: null })], opt)
    expect(hazards[0].accidentLink).toBeNull()
  })

})

describe("同じ場所の重複を 1 つにまとめる", () => {
  const at = (kind: RawDangerPoint["kind"], region: RawDangerPoint["region"], focus: { x: number; y: number }, confidence = 0.8) =>
    point({ kind, region, focus, confidence })
  const kinds = (points: RawDangerPoint[]) => sanitizeDangerPoints(points, opt).hazards.map((h) => h.kind).sort()

  it("見るべき点がほとんど同じなら、種類がちがっても 1 つ", () => {
    expect(kinds([
      at("blind_corner", { x: 0.1, y: 0.3, w: 0.2, h: 0.3 }, { x: 0.28, y: 0.45 }, 0.9),
      at("no_sidewalk", { x: 0.2, y: 0.4, w: 0.4, h: 0.4 }, { x: 0.3, y: 0.46 }),
    ])).toEqual(["blind_corner"])
  })

  it("似た種類は、片方の枠がもう片方の中に入っていれば 1 つ", () => {
    expect(kinds([
      at("blind_corner", { x: 0.1, y: 0.3, w: 0.4, h: 0.4 }, { x: 0.45, y: 0.6 }, 0.9),
      at("popout_spot", { x: 0.15, y: 0.35, w: 0.12, h: 0.12 }, { x: 0.2, y: 0.4 }),
    ])).toEqual(["blind_corner"])
  })

  it("角と「歩道のない道」のように意味がちがうものは、枠が重なっても両方残す", () => {
    expect(kinds([
      at("blind_corner", { x: 0.2, y: 0.4, w: 0.15, h: 0.15 }, { x: 0.33, y: 0.45 }),
      at("no_sidewalk", { x: 0.1, y: 0.4, w: 0.45, h: 0.45 }, { x: 0.25, y: 0.75 }),
    ])).toEqual(["blind_corner", "no_sidewalk"])
  })

  it("枠がほとんど同じでも、種類も見る所もちがえば両方残す(水たまりと「歩道のない道」)", () => {
    const region = { x: 0.05, y: 0.5, w: 0.45, h: 0.4 }
    const puddle = at("flood_dip", region, { x: 0.42, y: 0.8 })
    expect(kinds([at("no_sidewalk", { ...region, x: 0.07 }, { x: 0.14, y: 0.6 }), puddle])).toEqual(["flood_dip", "no_sidewalk"])
    // 似た種類なら、枠が重なるだけで 1 つにまとめる
    expect(kinds([at("narrow_sidewalk", { ...region, x: 0.07 }, { x: 0.42, y: 0.8 }, 0.9), at("no_sidewalk", region, { x: 0.14, y: 0.6 })])).toEqual(["narrow_sidewalk"])
  })

  it("横断どうしの枠が重なっていれば、同じ 1 本の横断歩道として 1 つにまとめる(右と左・中央と端に、同じ危険を 2 つ並べない)", () => {
    // 計測で実際に 2 つ並んだ形: 点は 0.25 はなれていて、枠は半分ほど重なっている
    const left = { x: 0.19, y: 0.62, w: 0.42, h: 0.08 }
    const rightEdge = { x: 0.52, y: 0.61, w: 0.2, h: 0.09 }
    for (const kind of ["turning_car", "crossing_no_signal"] as const) {
      expect(kinds([at("turning_car", left, { x: 0.39, y: 0.66 }), at(kind, rightEdge, { x: 0.64, y: 0.67 }, 0.6)])).toEqual(["turning_car"])
    }
  })

  it("交差点の手前と奥の横断歩道・横断歩道のわきの車の出入口は、別の場所として残す", () => {
    const near = { x: 0.15, y: 0.75, w: 0.6, h: 0.15 }
    expect(kinds([
      at("turning_car", near, { x: 0.4, y: 0.84 }),
      at("turning_car", { x: 0.35, y: 0.63, w: 0.35, h: 0.06 }, { x: 0.52, y: 0.67 }),
    ])).toHaveLength(2)
    // 手前の枠を大きめに囲むと、奥の枠にかかる。見る点の高さがずれているので、手前を消して奥だけ残すことはしない
    for (const far of [{ x: 0.35, y: 0.6, w: 0.35, h: 0.14 }, { x: 0.35, y: 0.63, w: 0.35, h: 0.06 }]) {
      expect(kinds([
        at("turning_car", { x: 0.15, y: 0.65, w: 0.6, h: 0.25 }, { x: 0.4, y: 0.84 }, 0.6),
        at("turning_car", far, { x: 0.52, y: 0.67 }),
      ])).toHaveLength(2)
    }
    // 出入口の枠は、横断歩道のはしに少しかかることがある
    expect(kinds([
      at("turning_car", near, { x: 0.4, y: 0.84 }),
      at("driveway", { x: 0.68, y: 0.6, w: 0.2, h: 0.22 }, { x: 0.82, y: 0.7 }),
    ])).toHaveLength(2)
  })

  it("左右に分かれた同じ種類の角は、両方残す", () => {
    expect(kinds([
      at("blind_corner", { x: 0.1, y: 0.3, w: 0.15, h: 0.2 }, { x: 0.22, y: 0.42 }),
      at("blind_corner", { x: 0.75, y: 0.3, w: 0.15, h: 0.2 }, { x: 0.78, y: 0.42 }),
    ])).toHaveLength(2)
  })
})

describe("同じ種類の危険が 2 つある写真の問題", () => {
  it("あいだに別の種類がはさまっても、同じ問題を 2 回出さない", () => {
    const corner = (x: number, confidence: number) => point({ kind: "blind_corner", region: { x, y: 0.3, w: 0.15, h: 0.2 }, focus: { x: x + 0.07, y: 0.4 }, confidence })
    const between = point({ kind: "crossing_no_signal", region: { x: 0.4, y: 0.7, w: 0.2, h: 0.15 }, focus: { x: 0.5, y: 0.77 }, confidence: 0.85 })
    const { hazards, quizzes } = sanitizeDangerPoints([corner(0.05, 0.9), between, corner(0.8, 0.8)], opt)
    expect(hazards.map((h) => h.kind)).toEqual(["blind_corner", "crossing_no_signal", "blind_corner"])
    expect(quizzes[0].question).not.toBe(quizzes[2].question)
  })
})

describe("selectCandidates (見直しに回す候補)", () => {
  it("優先度の高い順に上限まで選び、必ず focus を入れ、入力は書き換えない", () => {
    const raw = [
      point({ kind: "flood_dip", severity: "low", region: { x: 0.05, y: 0.8, w: 0.15, h: 0.15 } }),
      point({ region: { x: 0.4, y: 0.4, w: 0.2, h: 0.2 } }),
      point({ confidence: DISPLAY_CONF_MIN - 0.01, region: { x: 0.8, y: 0.1, w: 0.1, h: 0.1 } }),
    ]
    const before = structuredClone(raw)
    const picked = selectCandidates(raw, 6)
    expect(picked.map((p) => p.kind)).toEqual(["blind_corner", "flood_dip"])
    expect(picked[0].focus!.x).toBeCloseTo(0.5, 10)
    expect(selectCandidates(raw, 1)).toHaveLength(1)
    expect(raw).toEqual(before)
  })
})

describe("sanitizeScene (おうちの人むけの道のようす)", () => {
  it("読みとりは残し、英字・長すぎる文だけを捨てる", () => {
    expect(sanitizeScene({ sidewalk: "none", signal: true, detail: "歩道のない道。" })).toEqual({ sidewalk: "none", signal: true, detail: "歩道のない道。" })
    expect(sanitizeScene({ sidewalk: "narrow", signal: null, detail: "narrow road" })!.detail).toBeNull()
    expect(sanitizeScene({ sidewalk: "narrow", signal: null, detail: "あ".repeat(300) })!.detail).toBeNull()
    expect(sanitizeScene(null)).toBeNull()
  })
})

function safePoint(overrides: Partial<RawSafePoint> = {}): RawSafePoint {
  return {
    kind: "narrow_sidewalk",
    kidType: "ガードレール",
    region: { x: 0.1, y: 0.1, w: 0.15, h: 0.15 },
    ...overrides,
  }
}

describe("sanitizeSafePoints (逆モード)", () => {
  it("names the point and explains it with verified words for its kind and position", () => {
    const points = sanitizeSafePoints([safePoint()], opt)
    expect(points).toHaveLength(1)
    expect(points[0].type).toBe("ガードレール")
    expect(points[0].whyGood).toBe("おくの 左がわの さくが、車の 道と 歩く ところを わけて くれるよ。")
    expect(points[0].id).toBe("s1-safe-0")
  })

  it("uses the generic label when the kind is unknown", () => {
    const points = sanitizeSafePoints([safePoint({ kidType: "guardrail" })], opt)
    expect(points[0].type).toBe(SAFE_POINT_LABEL)
    expect(points[0].whyGood).toContain("くふう")
  })

  it("drops points without a region and caps the count", () => {
    const many: RawSafePoint[] = [
      safePoint({ region: undefined }),
      ...Array.from({ length: 5 }, (_, i) =>
        safePoint({ region: { x: i * 0.15, y: 0.5, w: 0.12, h: 0.12 } }),
      ),
    ]
    const points = sanitizeSafePoints(many, opt)
    expect(points.length).toBeLessThanOrEqual(MAX_SAFE_POINTS)
  })

  it("excludes full-screen safe regions", () => {
    expect(sanitizeSafePoints([safePoint({ region: { x: 0, y: 0, w: 1, h: 1 } })], opt)).toHaveLength(0)
  })

  // ガードレール・歩道・横断歩道は本質的に横長で、危険ポイント用の MAX_AREA(誤正解防止)を
  // 超えやすい。安全ポイントは採点対象ではないため、同じ上限で落とすと
  // 「あんぜん さがし」モード自体が消える(safeCount=0 → カード非表示)。
  it("keeps wide safe points (guardrail/sidewalk) whose area exceeds the danger MAX_AREA", () => {
    const guardrail = safePoint({ region: { x: 0.02, y: 0.6, w: 0.94, h: 0.28 } }) // area 0.263
    const sidewalk = safePoint({ region: { x: 0, y: 0.65, w: 1.0, h: 0.33 } }) // area 0.33
    const points = sanitizeSafePoints([guardrail, sidewalk], opt)
    expect(points).toHaveLength(2)
  })

  it("still excludes safe regions above MAX_SAFE_AREA (near full-screen)", () => {
    expect(
      sanitizeSafePoints([safePoint({ region: { x: 0, y: 0.2, w: 1, h: 0.7 } })], opt), // area 0.7
    ).toHaveLength(0)
  })
})
