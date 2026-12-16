import type { HunterRegion, HunterTap } from "@/lib/hunter/types"

/**
 * 旧採点・クイズの指先補正。当たり枠の面積計算には安全側の上限として同じ値を使う。
 * 画像幅の2.5%だけを許容し、AIの領域から明確に外れた場所は正解にしない。
 */
export const SPATIAL_TAP_MARGIN = 0.025

/** 点が margin 分だけ広げた region に入るか（端を含む）。 */
export function tapWithinRegion(
  tap: HunterTap,
  region: HunterRegion,
  margin: number = SPATIAL_TAP_MARGIN,
): boolean {
  return (
    tap.x >= region.x - margin &&
    tap.x <= region.x + region.w + margin &&
    tap.y >= region.y - margin &&
    tap.y <= region.y + region.h + margin
  )
}

/** v3: 写真の短辺の 0.8% ぶんのみ。横長・縦長でも指先補正が同じ半径の円になる。 */
export const TOUCH_RADIUS = 0.008

/** 許容域を広げない縮尺。縦横比を指定しても、どちらの辺にも TOUCH_RADIUS を超えて加点しない。 */
export function photoScale(aspect = 1) {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? Math.max(0.001, Math.min(1000, aspect)) : 1
  return { x: Math.max(1, ratio), y: Math.max(1, 1 / ratio) }
}

/** 幅と高さの異なる写真でも見た目に近い順にする(距離の単位は短辺)。 */
export function photoDistance(tap: HunterTap, point: { x: number; y: number }): number {
  const scale = photoScale(tap.photoAspect)
  return Math.hypot((tap.x - point.x) * scale.x, (tap.y - point.y) * scale.y)
}

export function closestOnZone(tap: HunterTap, region: HunterRegion) {
  return {
    x: Math.max(region.x, Math.min(tap.x, region.x + region.w)),
    y: Math.max(region.y, Math.min(tap.y, region.y + region.h)),
  }
}

/** 拡大決定・キーボード・マウスには補正を足さない。角の斜め外に四角い余白も作らない。 */
export function tapHitsZone(tap: HunterTap, region: HunterRegion, margin = TOUCH_RADIUS): boolean {
  const radius = tap.precise ? 0 : margin
  return photoDistance(tap, closestOnZone(tap, region)) <= radius + 1e-12
}
