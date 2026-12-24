import { describe, expect, it } from "vitest"

import type { RawDangerPoint, RawReviewPoint } from "@/lib/hunter/ai-schema"
import { fixKindByScene, fromCropPoint, MAX_FOCUS_SHIFT, mergeReview, regionAround, SURE_CONF_MIN, toCropPoint, UNREVIEWED_CONF_MIN } from "@/lib/hunter/review-merge"

const point = (over: Partial<RawDangerPoint> = {}): RawDangerPoint => ({
  kind: "blind_corner", region: { x: 0.1, y: 0.4, w: 0.2, h: 0.2 }, focus: { x: 0.28, y: 0.5 }, severity: "high", confidence: 0.8, evidence: "1回目", ...over,
})
const kept = (id: number, over: Partial<RawReviewPoint> = {}): RawReviewPoint => ({ id, keep: true, ...over })

describe("切り出した画像と写真全体の位置", () => {
  const area = { x: 0.2, y: 0.5, w: 0.4, h: 0.25 }
  it("行って戻ると同じ点になる", () => {
    const back = fromCropPoint(toCropPoint({ x: 0.3, y: 0.6 }, area), area)
    expect(back.x).toBeCloseTo(0.3, 10)
    expect(back.y).toBeCloseTo(0.6, 10)
  })
  it("切り出しの外の点は端に寄せ、切り出しが無ければそのまま", () => {
    expect(toCropPoint({ x: 0.9, y: 0.1 }, area)).toEqual({ x: 1, y: 0 })
    expect(toCropPoint({ x: 0.9, y: 0.1 }, null)).toEqual({ x: 0.9, y: 0.1 })
    expect(fromCropPoint({ x: 0.9, y: 0.1 }, null)).toEqual({ x: 0.9, y: 0.1 })
  })
})

describe("mergeReview", () => {
  it("落とされた候補は消え、残ったものは見直しの値で上書きする", () => {
    const merged = mergeReview([point(), point({ evidence: "2つ目" })], [
      { id: 1, keep: false },
      kept(2, { kind: "driveway", severity: "medium", confidence: 0.9, evidence: "見直し", thing: "シャッター", onSite: "車の出入りを見る" }),
    ])
    expect(merged).toHaveLength(1)
    expect(merged[0].point).toMatchObject({ kind: "driveway", severity: "medium", confidence: 0.9, evidence: "見直し", thing: "シャッター" })
    expect(merged[0].onSite).toBe("車の出入りを見る")
  })

  it("見直しに出てこない候補・見直しが無いときは、1 回目で確かなものだけ残す", () => {
    const sure = point({ confidence: UNREVIEWED_CONF_MIN })
    const unsure = point({ confidence: UNREVIEWED_CONF_MIN - 0.01 })
    expect(mergeReview([sure, unsure], [])).toHaveLength(1)
    expect(mergeReview([sure, unsure], null)).toHaveLength(1)
    expect(mergeReview([point({ confidence: undefined })], null)).toHaveLength(0)
  })

  it("全部落とされたときだけ、1 回目でとても確かだった先頭の 1 つを、もとの値のまま残す", () => {
    const dropAll = [{ id: 1, keep: false }, { id: 2, keep: false }, { id: 3, keep: false }]
    const weak = point({ confidence: SURE_CONF_MIN - 0.01, evidence: "弱い" })
    const sure = point({ confidence: SURE_CONF_MIN, evidence: "確か" })
    expect(mergeReview([weak, sure, sure], dropAll).map((m) => m.point)).toEqual([sure])
    expect(mergeReview([weak, weak], dropAll)).toEqual([])
    // 1 つでも残ったものがあれば、落とされた候補は戻さない
    expect(mergeReview([sure, weak], [{ id: 1, keep: false }, kept(2)]).map((m) => m.point.evidence)).toEqual(["弱い"])
  })

  it("拡大画像の中の点を写真全体へ直し、枠もその点が中に入るようにずらす", () => {
    const area = { x: 0, y: 0.3, w: 0.5, h: 0.4 }
    const [{ point: p }] = mergeReview([point()], [kept(1, { focus: { x: 0.7, y: 0.5 } })], [area])
    expect(p.focus!.x).toBeCloseTo(0.35, 10)
    expect(p.focus!.y).toBeCloseTo(0.5, 10)
    expect(p.region.w).toBe(0.2)
    expect(p.focus!.x).toBeGreaterThan(p.region.x)
    expect(p.focus!.x).toBeLessThan(p.region.x + p.region.w)
  })

  it("もとの場所から離れすぎた点は使わない(ほかの候補との取り違え)", () => {
    const far = { x: 0.3 + MAX_FOCUS_SHIFT + 0.05, y: 0.5 }
    expect(mergeReview([point()], [kept(1, { focus: far })])[0].point.focus).toEqual({ x: 0.28, y: 0.5 })
  })

  it("入力を書き換えない", () => {
    const candidates = [point()]
    const before = structuredClone(candidates)
    mergeReview(candidates, [kept(1, { focus: { x: 0.2, y: 0.45 }, kind: "driveway" })])
    expect(candidates).toEqual(before)
  })
})

describe("regionAround", () => {
  it("点が十分に中にあれば動かさず、外なら大きさを変えずにずらし、写真の外へは出さない", () => {
    const r = { x: 0.4, y: 0.4, w: 0.2, h: 0.2 }
    expect(regionAround(r, { x: 0.5, y: 0.5 })).toEqual(r)
    const moved = regionAround(r, { x: 0.99, y: 0.01 })
    expect(moved.w).toBe(0.2)
    expect(moved.x + moved.w).toBeLessThanOrEqual(1)
    expect(moved.y).toBeGreaterThanOrEqual(0)
  })
})

describe("fixKindByScene", () => {
  it("信号機が写っていれば「信号のない横断」を「曲がってくる車」に直す。ほかはそのまま", () => {
    const scene = { sidewalk: "separated" as const, signal: true, detail: null }
    expect(fixKindByScene("crossing_no_signal", scene)).toBe("turning_car")
    expect(fixKindByScene("blind_corner", scene)).toBe("blind_corner")
    expect(fixKindByScene("crossing_no_signal", { ...scene, signal: false })).toBe("crossing_no_signal")
    expect(fixKindByScene("crossing_no_signal", { ...scene, signal: null })).toBe("crossing_no_signal")
    expect(fixKindByScene("crossing_no_signal", null)).toBe("crossing_no_signal")
  })
})
