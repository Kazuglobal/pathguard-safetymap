import { describe, expect, it } from "vitest"
import { validateHunterResponse } from "@/lib/hunter/ai-schema"
import { photoClueText, safeEvidence, supportsClue } from "@/lib/hunter/photo-clue"
import { buildRevealItems } from "@/lib/hunter/reveal"
import { sanitizeDangerPoints } from "@/lib/hunter/sanitize"
import { replayExplore } from "@/lib/hunter/explore-replay"

const evidence = "ひだりの へいの はしで みちの さきが みえない"
const base = { kind: "blind_corner", confidence: 0.84, evidence }
const gemini = { ...base, box_2d: [460, 110, 610, 180], focus: [580, 170] }

function analyze(point: unknown, pixelSize?: { width: number; height: number }) {
  const parsed = validateHunterResponse({ dangerPoints: [point] }, { pixelSize })
  return sanitizeDangerPoints(parsed.dangerPoints, { sessionId: "case" })
}

describe("写真で見る目印と実際に押した位置", () => {
  it("keeps the same hint in Gemini YX and portrait Claude XY; display padding is not a hit", () => {
    const portrait = analyze({ ...base, box: [55, 460, 90, 610], focus: [85, 580] }, { width: 500, height: 1000 })
    for (const { hazards, notes } of [analyze(gemini), portrait]) {
      expect(hazards[0].region.w).toBeCloseTo(0.12)
      expect(hazards[0].hitRegion!.w).toBeCloseTo(0.07)
      const taps = [{ x: 0.2, y: 0.5 }, { x: 0.14, y: 0.515 }, { x: 0.17, y: 0.58 }]
      const result = replayExplore(taps, hazards)
      expect(result.outcomes[0].result).not.toBe("hit")
      expect(result.outcomes[1].result).toBe("hit")
      expect(result.outcomes[2].ignored).toBe(true)
      const [item] = buildRevealItems(hazards, result.discoveries, notes, { taps, outcomes: result.outcomes })
      expect(item.localized).toBe(true)
      expect(item.touch).toEqual(taps[1])
      expect(item.anchor).toEqual({ x: 0.17, y: 0.58 })
      expect(item.region).toEqual(hazards[0].hitRegion)
      expect(item.where).toContain("ひだり")
      expect(item.where).toContain("へいの はし")
      expect(item.where).not.toContain(evidence)
      expect(hazards[0]).not.toHaveProperty("evidence")
      expect(hazards[0]).not.toHaveProperty("touch")
    }
  })

  it("uses only known landmark words for a narrowing beside a white line", () => {
    const point = { x: 0.78, y: 0.92 }
    const words = photoClueText(point, "narrow_sidewalk", "右下の白線が歩道の端に近づき余地が狭い")
    expect(words).toContain("みぎ した")
    expect(words).toContain("しろい せん")
    expect(words).not.toContain("余地")
    expect(photoClueText(point, "narrow_sidewalk")).not.toContain("しろい せん")
  })

  it("never snaps inconsistent, missing or opaque evidence to an exact point", () => {
    for (const changes of [
      { focus: undefined }, { focus: [500, 200] }, { focus: [170, 580] },
      { evidence: undefined }, { evidence: "？？？" }, { evidence: "くるま" },
      { evidence: "右の へいが みちを かくす" }, { evidence: "ここは たぶん 車が くる" },
      { confidence: undefined }, { confidence: 0.5 }, { confidence: true },
    ]) {
      const { hazards, notes } = analyze({ ...gemini, ...changes })
      expect(notes[0]?.localized).toBeUndefined()
      const [item] = buildRevealItems(hazards, [], notes)
      expect(item.localized).toBe(false)
      expect(item.touch).toBeUndefined()
    }
  })

  it("rejects coerced or unplaceable boxes and never clamps a pixel focus onto a photo edge", () => {
    for (const x of [null, false, "", "  ", -0.1, 0.95, NaN]) {
      expect(analyze({ ...base, region: { x, y: 0.1, w: 0.2, h: 0.25 } }).hazards).toHaveLength(0)
    }
    const { hazards, notes } = analyze(
      { ...base, box: [0, 800, 85, 1000], focus: [50, 1050] }, { width: 500, height: 1000 },
    )
    expect(notes[0].localized).toBeUndefined()
    expect(hazards[0].focusPoint!.y).toBeCloseTo(0.9)
  })

  it("keeps an old, mismatched or ungraded tap from appearing on a different discovery", () => {
    const { hazards, notes } = analyze(gemini)
    const taps = [{ x: 0.162, y: 0.51 }]
    const result = replayExplore(taps, hazards)
    expect(buildRevealItems(hazards, result.discoveries, [])[0].localized).toBe(false)
    expect(buildRevealItems(hazards, [], notes, { taps, outcomes: result.outcomes })[0].touch).toBeUndefined()
    expect(buildRevealItems(hazards, result.discoveries, notes, { taps: [], outcomes: result.outcomes })[0].touch).toBeUndefined()
  })

  it("ignores identifiers, certainty, low-information and unsupported location claims", () => {
    for (const source of ["abc", "９００号", "ぜったい あんぜん", "判断できない", "❓"]) expect(safeEvidence(source)).toBeNull()
    expect(supportsClue("へいの はし", { x: 0.1, y: 0.5 })).toBe(false)
    expect(supportsClue(evidence, { x: 0.9, y: 0.5 })).toBe(false)
  })
})
