// =============================================
// きけんハンター 探索モード 採点ロジック (純粋関数)
// 設計書: docs/plans/2026-06-26-kiken-hunter-design.md
// React/IO/副作用なし。すべてイミュータブル。
//
// 方針B: Geminiのbboxを品質ゲートに通した「正確な当たり判定」+ ヒント。
//  - hit は子どもの指先分だけ補正し、明確に外れた場所は正解にしない。
//  - 外れ(near/miss)には最近傍の未発見hazardへの温度感・方向を付け、
//    自己修正できるようにする(自動発見はしない=最後は子のタップ)。
// =============================================

import type { RiskSeverity } from "@/lib/hazard-game-types"
import type {
  HunterDirection,
  HunterHazard,
  HunterRegion,
  HunterTap,
  HunterTapOutcome,
  HunterTemperature,
} from "@/lib/hunter/types"
import {
  closestOnZone, photoDistance, photoScale, SPATIAL_TAP_MARGIN, tapHitsZone, tapWithinRegion, TOUCH_RADIUS,
} from "@/lib/hunter/spatial-hit"
import { anchorOf, hitZoneOf } from "@/lib/hunter/hit-zone"

/** severity ごとの基礎点 */
export const SEVERITY_POINTS: Record<RiskSeverity, number> = {
  high: 150,
  medium: 100,
  low: 50,
}

/** severity の重み(複数hit候補・統合時の優先度) */
const WEIGHT_BY_SEVERITY: Record<RiskSeverity, number> = {
  high: 3,
  medium: 2,
  low: 1,
}

/** hit ゾーンを各辺へ拡張する既定マージン(指先補正のみ)。 */
export const HIT_MARGIN = TOUCH_RADIUS
/** near ゾーンを各辺へ拡張する既定マージン */
export const NEAR_OUTER = 0.18

/** 温度のしきい値(タップ〜最近傍hazard中心の距離) */
const HOT_DISTANCE = 0.18
const WARM_DISTANCE = 0.34

/** コンボ倍率の上限 */
const MAX_COMBO_MULTIPLIER = 2
/** コンボ 1 段あたりの増分 */
const COMBO_STEP = 0.1

export interface JudgeTapOptions {
  /** v1/v2 の発行済みの正解鍵だけは、従来の矩形補正と重み順で数える。 */
  legacy?: boolean
  /** hit 判定ゾーンの拡張マージン。既定 HIT_MARGIN。 */
  hitMargin?: number
  /** near 判定ゾーンの拡張マージン。既定 NEAR_OUTER。 */
  nearMargin?: number
}

/** 点が region に内包されるか (端を含む)。 */
function regionContains(region: HunterRegion, tap: HunterTap): boolean {
  return (
    tap.x >= region.x &&
    tap.x <= region.x + region.w &&
    tap.y >= region.y &&
    tap.y <= region.y + region.h
  )
}

/** region を各辺 margin だけ拡張した新しい region を返す。 */
function expandRegion(region: HunterRegion, margin: number): HunterRegion {
  return {
    x: region.x - margin,
    y: region.y - margin,
    w: region.w + margin * 2,
    h: region.h + margin * 2,
  }
}

/** タップ〜最近傍hazard中心の距離を温度感へ。 */
export function tapTemperature(d: number): HunterTemperature {
  if (d <= HOT_DISTANCE) return "hot"
  if (d <= WARM_DISTANCE) return "warm"
  return "cold"
}

/** タップから hazard 中心への大まかな方向(上下左右)。同点は null。 */
export function tapDirection(tap: HunterTap, center: { x: number; y: number }): HunterDirection | null {
  const scale = photoScale(tap.photoAspect)
  const dx = (center.x - tap.x) * scale.x
  const dy = (center.y - tap.y) * scale.y
  if (dx === 0 && dy === 0) return null
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left"
  return dy >= 0 ? "down" : "up"
}

/**
 * 未発見hazardのうち、タップに最も近いものとその距離を返す。無ければ null。
 * v3 の誘導は長い物の端でも正しい方へ向ける。枠の外からは最短の辺を基準にする。
 */
export function nearestUnfound(
  tap: HunterTap,
  hazards: readonly HunterHazard[],
  foundIds: ReadonlySet<string>,
  legacy = false,
): { hazardId: string | null; distance: number } {
  let bestId: string | null = null
  let best = Infinity
  for (const hazard of hazards) {
    if (foundIds.has(hazard.id)) continue
    const d = photoDistance(tap, legacy ? anchorOf(hazard) : closestOnZone(tap, hitZoneOf(hazard)))
    if (d < best) {
      best = d
      bestId = hazard.id
    }
  }
  return { hazardId: bestId, distance: best }
}

/** 直接押した枠 → 枠までの距離 → 注目点までの距離。危険度は同点のときだけ。 */
function pickTarget(tap: HunterTap, hazards: readonly HunterHazard[], found: ReadonlySet<string>, options: JudgeTapOptions) {
  let best: HunterHazard | null = null
  let bestEdge = Infinity
  let bestFocus = Infinity
  let bestWeight = -Infinity
  for (const hazard of hazards) {
    const region = hitZoneOf(hazard)
    if (options.legacy) {
      if (found.has(hazard.id) || !tapWithinRegion(tap, region, options.hitMargin)) continue
    } else if (!tapHitsZone(tap, region, options.hitMargin)) continue

    const weight = WEIGHT_BY_SEVERITY[hazard.severity] * hazard.confidence
    const edge = options.legacy ? 0 : photoDistance(tap, closestOnZone(tap, region))
    const focus = options.legacy ? 0 : photoDistance(tap, anchorOf(hazard))
    // 発見済みの枠も比較: 同じ所の連打で、近くの別の危険まで見つけたことにしない。
    // ただし枠と注目点が重なり区別できないときは、未発見の候補にもたどりつけるようにする。
    if (edge > bestEdge || (edge === bestEdge && focus > bestFocus)) continue
    if (best && edge === bestEdge && focus === bestFocus) {
      const claimed = found.has(hazard.id)
      if (claimed !== found.has(best.id) ? claimed : weight <= bestWeight) continue
    }
    best = hazard
    bestWeight = weight
    bestEdge = edge
    bestFocus = focus
  }
  return best
}

/** 画面と再採点で同じ当たり枠、向き、距離を使う。旧鍵は以前のルールのまま。 */
export function judgeTap(
  input: HunterTap,
  hazards: readonly HunterHazard[],
  foundIds: ReadonlySet<string>,
  options: JudgeTapOptions = {},
): HunterTapOutcome {
  const tap = options.legacy ? { x: input.x, y: input.y } : input
  const hit = pickTarget(tap, hazards, foundIds, options)
  if (hit && !foundIds.has(hit.id)) {
    const direct = tapWithinRegion(tap, hitZoneOf(hit), 0)
    return {
      result: "hit", hazardId: hit.id, points: SEVERITY_POINTS[hit.severity],
      ...(!options.legacy ? { matchKind: direct ? "direct" as const : "assisted" as const } : {}),
    }
  }

  const repeat = options.legacy
    ? hazards.some((h) => foundIds.has(h.id) && tapWithinRegion(tap, hitZoneOf(h), options.hitMargin ?? SPATIAL_TAP_MARGIN))
    : Boolean(hit)
  const repeatFlag = repeat ? { alreadyFound: true as const } : {}
  const nearest = nearestUnfound(tap, hazards, foundIds, options.legacy)
  if (nearest.hazardId === null) {
    return { result: "miss", hazardId: null, points: 0, nearestId: null, ...repeatFlag }
  }
  const nearestHazard = hazards.find((h) => h.id === nearest.hazardId) as HunterHazard
  const region = hitZoneOf(nearestHazard)
  const nearMargin = options.nearMargin ?? NEAR_OUTER
  const direction = tapDirection(tap, options.legacy ? anchorOf(nearestHazard) : closestOnZone(tap, region))
  const inNear = options.legacy
    ? regionContains(expandRegion(region, nearMargin), tap)
    : nearest.distance <= nearMargin
  return {
    result: inNear ? "near" : "miss",
    hazardId: inNear ? nearestHazard.id : null,
    points: 0,
    nearestId: nearest.hazardId,
    temperature: tapTemperature(nearest.distance),
    direction,
    ...repeatFlag,
  }
}

/**
 * n 回連続 hit の倍率。
 * 1hit -> 1.0, 2 -> 1.1, ... 上限 2.0。n <= 0 は 1。
 */
export function comboMultiplier(consecutiveHits: number): number {
  if (consecutiveHits <= 0) return 1
  return Math.min(MAX_COMBO_MULTIPLIER, 1 + COMBO_STEP * (consecutiveHits - 1))
}

export interface ReplayResult {
  score: number
  matches: number
  comboMax: number
  outcomes: HunterTapOutcome[]
}

/**
 * 権威ある再採点。taps を順に replay し、コンボを適用して集計する。
 * - hit: consecutiveHits を加算し comboMultiplier を base 点へ適用 (四捨五入)。
 * - near/miss: consecutiveHits を 0 にリセット。
 */
export function scoreSession(
  taps: readonly HunterTap[],
  hazards: readonly HunterHazard[],
  options?: JudgeTapOptions,
): ReplayResult {
  const found = new Set<string>()
  const outcomes: HunterTapOutcome[] = []
  let consecutiveHits = 0
  let comboMax = 0
  let score = 0

  for (const tap of taps) {
    const base = judgeTap(tap, hazards, found, { ...options, legacy: true })

    if (base.result === "hit" && base.hazardId !== null) {
      consecutiveHits += 1
      const multiplier = comboMultiplier(consecutiveHits)
      const awarded = Math.round(base.points * multiplier)
      found.add(base.hazardId)
      score += awarded
      if (consecutiveHits > comboMax) {
        comboMax = consecutiveHits
      }
      outcomes.push({ result: "hit", hazardId: base.hazardId, points: awarded })
      continue
    }

    consecutiveHits = 0
    outcomes.push(base)
  }

  return { score, matches: found.size, comboMax, outcomes }
}
