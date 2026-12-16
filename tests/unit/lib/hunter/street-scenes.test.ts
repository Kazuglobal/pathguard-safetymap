import { describe, it, expect } from "vitest"
import { buildAccidentSummary } from "@/lib/hunter/accident-context"
import { splitFurigana } from "@/lib/hunter/furigana"
import { KID_DANGER_KINDS } from "@/lib/hunter/kid-copy"
import { buildStreetScenes, streetEvidence } from "@/lib/hunter/street-scenes"
import type { HunterHazard, HunterDangerKind, HunterAccidentSummary } from "@/lib/hunter/types"

const coverage = { radiusMeters: 300, minYear: 2021, maxYear: 2025 }
const summary: HunterAccidentSummary = {
  ...buildAccidentSummary(null),
  hasData: true,
  coverage,
  totalAccidents: 6,
  topAccidentType: "人対車両",
  topAccidentTypes: ["人対車両", "車両相互"],
}

function photo(kind: HunterDangerKind, patch: Partial<HunterHazard> = {}): HunterHazard {
  return {
    id: kind, kind, type: "写真の候補", confidence: 0.8, severity: "medium",
    region: { x: 0.4, y: 0.3, w: 0.3, h: 0.2 },
    kidExplanation: "写真の説明", safeAction: "自由文の指示", accidentLink: "落下物",
    ...patch,
  }
}

describe("streetEvidence", () => {
  it("reports only verified scope, no location, child count, risk, or fabricated time", () => {
    const evidence = streetEvidence({ ...summary, childInvolved: 2, riskLabel: "非常に危険", peakTimeSlot: "8時" })
    expect(evidence.status).toBe("records")
    expect(evidence.title).toBe("半径300m・2021〜2025年・6件")
    expect(evidence.source).toContain("警察庁")
    expect(evidence.sourceUrl).toMatch(/^https:\/\/www\.npa\.go\.jp\//)
    expect(JSON.stringify(evidence)).not.toMatch(/子ども|非常に危険|8時|latitude|longitude/)
    expect(evidence.detail).toContain("再現や予測ではありません")
  })

  it("never relabels a failed query, legacy summary or inconsistent data as zero", () => {
    for (const value of [null, buildAccidentSummary(null), { ...summary, coverage: undefined },
      { ...summary, totalAccidents: -1 }, { ...summary, totalAccidents: 0 },
      { ...summary, hasData: false }, { ...summary, coverage: { ...coverage, radiusMeters: 0 } },
      { ...summary, coverage: { ...coverage, maxYear: 2018 } }]) {
      const result = streetEvidence(value)
      expect(result.status).toBe("unknown")
      expect(result.title).not.toContain("0件")
      expect(result.sourceUrl).toBeUndefined()
    }
  })

  it("keeps a valid empty result and a demo distinct", () => {
    const empty = streetEvidence({ ...buildAccidentSummary(null), coverage })
    expect(empty.status).toBe("none")
    expect(empty.title).toContain("0件")
    expect(empty.detail).toContain("安全とは限りません")
    const demo = streetEvidence({ ...summary, coverage: { ...coverage, demo: true } })
    expect(demo.status).toBe("demo")
    expect(demo.title).toContain("架空")
    expect(demo.sourceUrl).toBeUndefined()
    expect(JSON.stringify(demo)).not.toMatch(/警察庁|6件/)
  })
})

describe("buildStreetScenes", () => {
  it("uses all supported photo kinds and keeps separate placements of the same kind", () => {
    const supported = KID_DANGER_KINDS.filter((kind) => kind !== "other")
    const hazards = [...supported.map((kind) => photo(kind)), photo("blind_corner", { id: "other-corner" })]
    const scenes = buildStreetScenes(hazards, null)
    expect(scenes.map((s) => s.kind)).toEqual([...supported, "blind_corner"])
    for (const scene of scenes) {
      expect(scene.priorityReason).toBeNull()
      expect(scene.action).not.toBe(scene.hazard.safeAction)
      expect(scene.reveal).not.toContain("写真")
      const copy = [scene.title, scene.hint, scene.reveal, scene.action].join(" ")
      expect(splitFurigana(copy).filter((token) => !token.r && /[一-龯]/.test(token.t))).toEqual([])
    }
  })

  it("suppresses failed/empty detections, unsupported and invalid geometry, even if accidents exist", () => {
    expect(buildStreetScenes([], summary)).toEqual([])
    expect(buildStreetScenes([
      photo("other"), photo("turning_car", { kind: undefined }),
      photo("flood_dip", { confidence: 0.2 }), photo("blind_corner", { confidence: NaN }),
      photo("popout_spot", { region: { x: -0.1, y: 0, w: 0.1, h: 0.1 } }),
      photo("narrow_sidewalk", { region: { x: 1, y: 0, w: 0.1, h: 0.1 } }),
    ], summary)).toEqual([])
  })

  it("uses a validated focus point or region center, not a supposed bearing", () => {
    const left = photo("blind_corner", { focusPoint: { x: 0.42, y: 0.35 } })
    const right = photo("turning_car", { focusPoint: { x: 0.42, y: 0.7 } })
    expect(buildStreetScenes([left, right, left], null).map((s) => s.side)).toEqual(["left", "right"])
  })

  it("prioritizes matching photo suggestions without changing source arrays or adding hazards", () => {
    const photos = [photo("falling_object"), photo("blind_corner"), photo("turning_car"), photo("flood_dip")]
    const result = buildStreetScenes(Object.freeze(photos), summary)
    expect(result.map((s) => s.kind)).toEqual(["turning_car", "falling_object", "blind_corner", "flood_dip"])
    expect(result[0].priorityReason).toContain("人対車両")
    expect(result[0].priorityReason).not.toContain("右左折")
    expect(result.slice(1).every((s) => s.priorityReason === null)).toBe(true)
    expect(buildStreetScenes(photos, summary)).toEqual(result)
    expect(buildStreetScenes(photos, { ...summary, coverage: undefined }).map((s) => s.hazard)).toEqual(photos)
  })

  it("supports a local bicycle example while keeping actor, narration and relevance consistent", () => {
    const photos = [photo("flood_dip"), photo("parked_car_shadow")]
    const bike = { ...summary, bicycleReported: true as const }
    const example = buildStreetScenes(photos, bike)
    expect(example[0].actor).toBe("bicycle")
    expect(example[0].reveal).toContain("自転車")
    expect(example[0].priorityReason).toContain("自転車の関与")
    expect(example[1].actor).toBe("water")
    expect(buildStreetScenes(photos, { ...bike, coverage: { ...coverage, demo: true } })[0].priorityReason).toContain("架空")
    expect(buildStreetScenes(photos, null)[1].actor).toBe("pedestrian")
  })

  it("uses detailed labels only as a topic, not every generic vehicle record as a blind corner", () => {
    const photos = [photo("parked_car_shadow"), photo("blind_corner")]
    const result = buildStreetScenes(photos, { ...summary, topAccidentTypes: ["追突", "出会い頭衝突"] })
    expect(result[0].priorityReason).toContain("出会い頭")
    expect(result[1].priorityReason).toBeNull()
    expect(buildStreetScenes(photos, summary).every((s) => !s.priorityReason)).toBe(true)
  })
})
