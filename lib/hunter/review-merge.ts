// =============================================
// きけんハンター 見直しの結果を 1 回目の候補へ重ねる (純粋ロジック)
//  - keep=false は落とす。見直しに出てこなかった候補は、確かなものだけ残す。
//  - 見るべき点(focus)は、拡大した画像の中の位置で答えさせ、ここで写真全体の位置へ直す。
//  - 直した点は、もとの場所の近くのときだけ使う(ほかの候補との取り違えを防ぐ)。
//  - 見直しそのものが失敗したときは、1 回目で確かなものだけを決まった文で出す。
// =============================================

import type { RawAiRegion, RawDangerPoint, RawReviewPoint } from "@/lib/hunter/ai-schema"
import type { HunterPoint, HunterRegion } from "@/lib/hunter/types"

/** 見直しを通っていない候補を残してよい、1 回目の確からしさの下限(通ったものより厳しくする)。 */
export const UNREVIEWED_CONF_MIN = 0.65
/** focus の直しを受け入れる、もとの枠のふちからの距離(写真の辺に対する割合)。 */
export const MAX_FOCUS_SHIFT = 0.12
/** 枠をずらすとき、focus と枠のふちの間に残す余白(枠の辺に対する割合)。 */
const FOCUS_INSET = 0.2

/** 写真全体の点を、切り出した範囲の中の点(0..1)にする。範囲の外は端に寄せる。 */
export function toCropPoint(p: HunterPoint, area: HunterRegion | null): HunterPoint {
  if (!area) return p
  const unit = (v: number) => Math.min(1, Math.max(0, v))
  return { x: unit((p.x - area.x) / area.w), y: unit((p.y - area.y) / area.h) }
}

/** 切り出した範囲の中の点(0..1)を、写真全体の点へ戻す。 */
export function fromCropPoint(p: HunterPoint, area: HunterRegion | null): HunterPoint {
  return area ? { x: area.x + p.x * area.w, y: area.y + p.y * area.h } : p
}

/** 点が枠の中か、枠のふちから margin 以内にあるか。 */
function nearRegion(p: HunterPoint, r: RawAiRegion, margin: number): boolean {
  return p.x >= r.x - margin && p.x <= r.x + r.w + margin && p.y >= r.y - margin && p.y <= r.y + r.h + margin
}

/** 枠の大きさは変えずに、focus がふちに寄りすぎないところまで枠をずらす(写真の外へは出さない)。 */
export function regionAround(r: RawAiRegion, focus: HunterPoint): RawAiRegion {
  const shift = (start: number, length: number, at: number) => {
    const inset = length * FOCUS_INSET
    const moved = Math.min(Math.max(start, at - length + inset), at - inset)
    return Math.max(0, Math.min(moved, 1 - length))
  }
  return { x: shift(r.x, r.w, focus.x), y: shift(r.y, r.h, focus.y), w: r.w, h: r.h }
}

function refinedPlace(
  original: RawDangerPoint,
  review: RawReviewPoint,
  area: HunterRegion | null,
): Pick<RawDangerPoint, "region" | "focus"> {
  const kept = { region: original.region, focus: original.focus }
  if (!review.focus) return kept
  const focus = fromCropPoint(review.focus, area)
  if (!nearRegion(focus, original.region, MAX_FOCUS_SHIFT)) return kept
  return { region: regionAround(original.region, focus), focus: { ...focus } }
}

function isSureEnough(point: RawDangerPoint): boolean {
  return (point.confidence ?? 0) >= UNREVIEWED_CONF_MIN
}

/** 写真全体の scene.signal は別の交差点のことがある。この横断を制御する信号を確認できたときだけ直す。 */
function correctCrossingKind(point: RawDangerPoint): RawDangerPoint {
  return point.kind === "crossing_no_signal" && point.signalControlsCrossing === true
    ? { ...point, kind: "turning_car" }
    : point
}

export interface MergedPoint {
  readonly point: RawDangerPoint
  readonly onSite?: string
}

/**
 * 1 回目の候補(番号は 1 から順)に、見直しの結果を重ねる。reviews が null なら見直しなし。
 * cropAreas[i] は候補 i を切り出した範囲(拡大を見せていなければ null)。
 */
export function mergeReview(
  candidates: readonly RawDangerPoint[],
  reviews: readonly RawReviewPoint[] | null,
  cropAreas: readonly (HunterRegion | null)[] = [],
): MergedPoint[] {
  const byId = new Map((reviews ?? []).map((r) => [r.id, r]))
  return candidates.flatMap((original, i): MergedPoint[] => {
    const review = byId.get(i + 1)
    if (!review) return isSureEnough(original) ? [{ point: correctCrossingKind(original) }] : []
    if (!review.keep) return []
    return [
      {
        point: correctCrossingKind({
          ...original,
          ...refinedPlace(original, review, cropAreas[i] ?? null),
          kind: review.kind ?? original.kind,
          signalControlsCrossing: review.signalControlsCrossing ?? original.signalControlsCrossing,
          severity: review.severity ?? original.severity,
          confidence: review.confidence ?? original.confidence,
          evidence: review.evidence ?? original.evidence,
          thing: review.thing,
          accidentLink: review.accidentLink,
        }),
        ...(review.onSite ? { onSite: review.onSite } : {}),
      },
    ]
  })
}
