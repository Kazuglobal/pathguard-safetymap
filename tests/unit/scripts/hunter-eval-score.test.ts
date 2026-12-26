import { describe, expect, it } from "vitest"

import type { HunterHazard } from "@/lib/hunter/types"
import { judgeHazard, scorePhoto, summarizeScores, withHitZones, type PhotoTruth } from "@/scripts/hunter-eval/score"

const hazard = (kind: string, x: number, y: number, over: Partial<HunterHazard> = {}): HunterHazard => ({
  id: "h", type: "", kind: kind as HunterHazard["kind"], region: { x: x - 0.1, y: y - 0.1, w: 0.2, h: 0.2 }, focusPoint: { x, y },
  severity: "high", kidExplanation: "", safeAction: "", confidence: 0.8, ...over,
})
const truth: PhotoTruth = {
  must: [{ id: "corner", note: "", kinds: ["blind_corner"], areas: [[0.1, 0.3, 0.3, 0.5]], taps: [[0.2, 0.4]] }],
  ok: [{ id: "road", note: "", kinds: ["no_sidewalk"], areas: [[0, 0.3, 1, 1]] }],
}

describe("きけんハンターの正確さの採点", () => {
  it("的中・種類ちがい・的外れを分ける。must を ok より先に見る", () => {
    const items = [...truth.must!, ...truth.ok!]
    expect(judgeHazard(hazard("blind_corner", 0.2, 0.4), items)).toMatchObject({ verdict: "hit", truthId: "corner" })
    expect(judgeHazard(hazard("turning_car", 0.2, 0.4), items)).toMatchObject({ verdict: "wrong-kind", truthId: "corner", tapHits: null })
    expect(judgeHazard(hazard("blind_corner", 0.5, 0.05), items)).toMatchObject({ verdict: "off-target", truthId: null })
  })

  it("当たり枠が重なって別の危険が見つかったことになるなら、押して当たるに数えない", () => {
    const zone = { x: 0.1, y: 0.3, w: 0.2, h: 0.2 }
    const right = { ...hazard("blind_corner", 0.12, 0.32), id: "right", hitRegion: zone }
    const other = { ...hazard("flood_dip", 0.2, 0.41), id: "other", hitRegion: zone }
    expect(judgeHazard(right, truth.must!, [right]).tapHits).toBe(true)
    expect(judgeHazard(right, truth.must!, [right, other]).tapHits).toBe(false)
  })

  it("場所は合っていても、正しい所を押して当たらなければ tapHits は false", () => {
    const [near, far] = withHitZones([hazard("blind_corner", 0.2, 0.4), hazard("blind_corner", 0.3, 0.5, { region: { x: 0.28, y: 0.48, w: 0.1, h: 0.1 } })])
    expect(judgeHazard(near, truth.must!).tapHits).toBe(true)
    expect(judgeHazard(far, truth.must!).tapHits).toBe(false)
  })

  it("見つけた割合・的中・危険なし写真での誤報を数える", () => {
    const summary = summarizeScores([
      scorePhoto(truth, [hazard("blind_corner", 0.2, 0.4), hazard("turning_car", 0.5, 0.05)]),
      scorePhoto(truth, []),
      scorePhoto({ negative: true }, [hazard("blind_corner", 0.2, 0.4)]),
      scorePhoto({ negative: true }, []),
    ])
    expect(summary).toMatchObject({ photos: 4, hazards: 2, hit: 1, offTarget: 1, precision: 0.5, recall: 0.5, tapRate: 1, negatives: 2, negativeFalseAlarms: 1 })
  })
})
