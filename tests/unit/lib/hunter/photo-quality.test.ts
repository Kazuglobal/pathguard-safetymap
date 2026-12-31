import { describe, expect, it } from "vitest"

import { measurePhoto, photoIssue, QUALITY_CHECK_EDGE, qualityCheckSize } from "@/lib/hunter/photo-quality"

/** 明暗の格子。cell が大きく、contrast が小さいほど輪郭が弱い。 */
function checker(w: number, h: number, dark: number, light: number, cell: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const v = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0 ? dark : light
      data.set([v, v, v, 255], (y * w + x) * 4)
    }
  return data
}
const issueOf = (data: Uint8ClampedArray) => photoIssue(measurePhoto(data, 64, 48))

describe("写真の見えやすさ", () => {
  it("はっきり明るい写真は何も言わない", () => {
    expect(issueOf(checker(64, 48, 60, 200, 4))).toBeNull()
  })
  it("暗い写真は、輪郭が弱くても「ぼけ」ではなく「暗い」と言う", () => {
    expect(issueOf(checker(64, 48, 5, 20, 8))).toBe("dark")
  })
  it("明るくても輪郭がほとんど無ければ「ぼけ」と言う", () => {
    expect(issueOf(checker(64, 48, 120, 124, 16))).toBe("blurry")
  })
  it("夜でも街灯などの明るい所がしっかりあれば「暗い」と言わない", () => {
    const data = checker(64, 48, 5, 10, 4)
    for (let i = 0; i < 64 * 10; i += 1) data.set([220, 220, 220, 255], i * 4)
    expect(issueOf(data)).toBeNull()
  })
  it("調べる大きさは長い辺をそろえ、小さい写真は拡大しない", () => {
    expect(qualityCheckSize(4032, 3024)).toEqual({ width: QUALITY_CHECK_EDGE, height: 480 })
    expect(qualityCheckSize(300, 200)).toEqual({ width: 300, height: 200 })
  })
})
