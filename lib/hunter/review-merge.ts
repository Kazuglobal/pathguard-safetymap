// =============================================
// きけんハンター 見直しの結果を 1 回目の候補へ重ねる (純粋ロジック)
//  - keep=false は落とす。見直しに出てこなかった候補は、確かなものだけ残す。
//  - 見るべき点(focus)は、拡大した画像の中の位置で答えさせ、ここで写真全体の位置へ直す。
//  - 直した点は、もとの場所の近くのときだけ使う(ほかの候補との取り違えを防ぐ)。
//  - 見直しそのものが失敗したときは、1 回目で確かなものだけを決まった文で出す。
//  - 見直しが全部落としたときも、1 回目でとても確かだった 1 つは残す。
// =============================================

import type { RawAiRegion, RawDangerPoint, RawReviewPoint } from "@/lib/hunter/ai-schema"
import type { HunterDangerKind, HunterPoint, HunterRegion, HunterScene } from "@/lib/hunter/types"

/** 見直しを通っていない候補を残してよい、1 回目の確からしさの下限(通ったものより厳しくする)。 */
export const UNREVIEWED_CONF_MIN = 0.65
/**
 * 見直しで全部落とされても 1 つだけ残してよい、1 回目の確からしさの下限。
 * 計測ではこの帯の候補の 9 割が正しく、全部落とされた 2 回はどちらも、正しい危険まで消えていた。
 */
export const SURE_CONF_MIN = 0.85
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

/**
 * 読みとった道のようすと食い違う種類を直す。信号機が写っているのに「信号のない横断」と教えないための最後の砦
 * (依頼文にも書いているが、守られないことがある)。信号のある横断で気をつけるのは曲がってくる車なので、
 * turning_car に直す。
 */
export function fixKindByScene(kind: HunterDangerKind, scene: HunterScene | null): HunterDangerKind {
  return kind === "crossing_no_signal" && scene?.signal === true ? "turning_car" : kind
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
  const merged = candidates.flatMap((original, i): MergedPoint[] => {
    const review = byId.get(i + 1)
    if (!review) return isSureEnough(original) ? [{ point: original }] : []
    if (!review.keep) return []
    return [
      {
        point: {
          ...original,
          ...refinedPlace(original, review, cropAreas[i] ?? null),
          kind: review.kind ?? original.kind,
          severity: review.severity ?? original.severity,
          confidence: review.confidence ?? original.confidence,
          evidence: review.evidence ?? original.evidence,
          thing: review.thing,
          accidentLink: review.accidentLink,
        },
        ...(review.onSite ? { onSite: review.onSite } : {}),
      },
    ]
  })
  if (merged.length > 0) return merged
  // 候補は優先度の高い順に並んでいる
  const sure = candidates.find((c) => (c.confidence ?? 0) >= SURE_CONF_MIN)
  return sure ? [{ point: sure }] : []
}
