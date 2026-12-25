// =============================================
// きけんハンター 危険ポイントのサニタイズ&選別 (純粋ロジック)
// 生AIの危険ポイントを、タップ採点に使える HunterHazard[] へ落とす。
// 「的外れな正解」を構造的に排除するための後処理が核心:
//  - 面積フィルタ(全画面/極小を除外)
//  - IoU 重複統合(同じ場所の重複を1つに)
//  - severity×confidence ランキング + 件数 cap
//  - 最小サイズへ中心膨張(寛容な当たり判定の土台)
//  - 子どもに伝える文・行動・問題は、AI の文ではなく確かめた言葉で組み立てる
// React/IO/副作用なし。イミュータブル。
// =============================================

import type { RiskSeverity } from "@/lib/hazard-game-types"
import type {
  HunterHazard,
  HunterParentNote,
  HunterPoint,
  HunterRegion,
  HunterSafePoint,
  HunterScene,
} from "@/lib/hunter/types"
import { clampFocus, fitHitZones, SAFE_HIT_PROFILE } from "@/lib/hunter/hit-zone"
import { KID_SAFE_LABEL_BY_KIND, normalizeSafeKind } from "@/lib/hunter/safe-kinds"
import type { RawDangerPoint, RawSafePoint, RawScene } from "@/lib/hunter/ai-schema"
import {
  areSimilarKinds,
  KID_ACTION_BY_KIND,
  KID_LABEL_BY_KIND,
  SAFE_POINT_LABEL,
  SEVERITY_BY_KIND,
  type HunterDangerKind,
} from "@/lib/hunter/kid-copy"
import { whyDangerous, whyGood } from "@/lib/hunter/kid-phrases"
import { pickQuiz, type KidQuiz } from "@/lib/hunter/quiz-bank"
import { kidAccidentLabel } from "@/lib/hunter/accident-context"

/** 表示・採点対象とする最低 confidence。 */
export const DISPLAY_CONF_MIN = 0.45
/** confidence 欠落時の既定値。 */
export const DEFAULT_CONFIDENCE = 0.6
/**
 * 表示する枠の面積の上限。これより広い枠は、focus があれば focus のまわりへ縮めて残し、
 * 無ければ捨てる(どこを見ればよいか分からないため)。
 */
export const MAX_AREA = 0.22
/** 縮めて残してよい枠の上限。これより広い枠は「写真全体」を囲んだだけとみなして捨てる。 */
export const MAX_SHRINKABLE_AREA = 0.7
/**
 * 安全ポイント専用の面積上限。安全ポイントは採点対象でなく誤正解の害がない一方、
 * ガードレール・歩道・横断歩道は本質的に横長で MAX_AREA を超えやすい。
 * 危険ポイントと同じ上限で落とすと「あんぜん さがし」モード自体が消えるため、別枠にする。
 */
export const MAX_SAFE_AREA = 0.55
/** これより小さい面積(極小)は誤検出として除外。 */
export const MIN_AREA = 0.004
/** 枠の重なり(IoU)がこれを超え、見る所も近いか種類が似ていれば統合する。 */
export const IOU_DEDUP = 0.5
/** 見るべき点がこれより近ければ、種類がちがっても同じ場所として 1 つにする(指 1 本の幅の半分)。 */
export const SAME_SPOT_DISTANCE = 0.05
/** 似た種類どうしは、見るべき点がこれより近いか、片方の枠がほとんど中に入っていれば 1 つにする。 */
export const SIMILAR_SPOT_DISTANCE = 0.1
const CONTAINED_SHARE = 0.75
/**
 * 横断どうしは、枠がこれより重なり、高さもこれよりそろっていれば、同じ 1 本の横断歩道(右と左・中央と端)とみなす。
 * 計測した写真では、別の横断歩道は枠が重ならないか、手前と奥で高さがずれていた。
 */
const SAME_CROSSING_SHARE = 0.1
const SAME_CROSSING_HEIGHT = 0.5
const CROSSING_KINDS: readonly HunterDangerKind[] = ["crossing_no_signal", "turning_car"]
/** 当たり判定を寛容にするための最小辺(中心膨張)。 */
export const MIN_REGION = 0.12
/** 1枚あたりの危険ポイント上限(低学年の集中時間に配慮)。 */
export const MAX_HAZARDS = 5
/** 逆モードで提示する安全ポイントの上限。 */
export const MAX_SAFE_POINTS = 3
/** おうちの人むけに出す根拠(evidence)の最大文字数。超えたら出さない。 */
export const MAX_EVIDENCE_LENGTH = 80
/** おうちの人むけの「現地で確かめること」「道のようす」の最大文字数。 */
export const MAX_ON_SITE_LENGTH = 90
export const MAX_SCENE_LENGTH = 140

const WEIGHT_BY_SEVERITY: Record<RiskSeverity, number> = {
  high: 3,
  medium: 2,
  low: 1,
}

export interface SanitizeOptions {
  readonly sessionId: string
}

export interface SanitizeResult {
  /** タップ採点対象の危険ポイント(0..MAX_HAZARDS件)。 */
  readonly hazards: HunterHazard[]
  /** quizzes[i] は hazards[i] の種類の問題(確かめた問題集から選ぶ)。 */
  readonly quizzes: KidQuiz[]
  /** notes[i] は hazards[i] の おうちの人むけ根拠。危険のデータには入れない。 */
  readonly notes: HunterParentNote[]
  /** hazards[i] が、入力の何番目から来たか(ほかの情報を対応づけるため)。 */
  readonly sources: number[]
}

interface Candidate {
  /** 入力の何番目か。 */
  readonly source: number
  readonly kind: HunterDangerKind
  readonly region: HunterRegion
  readonly focus: HunterPoint | null
  readonly evidence: string | null
  readonly severity: RiskSeverity
  readonly confidence: number
  readonly rank: number
  readonly thing: string | null
  readonly accidentLink: string | null
}

function clamp01(v: number): number {
  if (Number.isNaN(v)) return 0
  if (v < 0) return 0
  if (v > 1) return 1
  return v
}

/** region を単位矩形に収める(x,y を 0..1、w,h を残り幅に clamp)。 */
function clampRegion(r: { x: number; y: number; w: number; h: number }): HunterRegion {
  const x = clamp01(r.x)
  const y = clamp01(r.y)
  const w = Math.max(0, Math.min(r.w, 1 - x))
  const h = Math.max(0, Math.min(r.h, 1 - y))
  return { x, y, w, h }
}

/**
 * 広すぎる枠を、focus を中に入れたまま MAX_AREA まで縮める(縦横の比は保つ)。
 * 手前に大きく写った生けがき・水たまり・道のはしは、原因が正しくても枠が広くなる。
 * 当たり枠は別に focus のまわりへ小さく作るので(hit-zone.ts)、残しても適当な所は当たりにならない。
 */
function shrinkToFocus(r: HunterRegion, focus: HunterPoint): HunterRegion {
  const scale = Math.sqrt(MAX_AREA / (r.w * r.h))
  const w = r.w * scale
  const h = r.h * scale
  const place = (at: number, start: number, full: number, size: number) =>
    Math.max(start, Math.min(at - size / 2, start + full - size))
  return { x: place(focus.x, r.x, r.w, w), y: place(focus.y, r.y, r.h, h), w, h }
}

/** 表示してよい枠に整える。小さすぎる・広すぎて縮められない枠は null。 */
function usableRegion(raw: { x: number; y: number; w: number; h: number }, focus: HunterPoint | null): HunterRegion | null {
  const region = clampRegion(raw)
  const area = region.w * region.h
  if (area < MIN_AREA || area > MAX_SHRINKABLE_AREA) return null
  if (area <= MAX_AREA) return region
  return focus ? shrinkToFocus(region, focus) : null
}

/** region を最小辺まで中心膨張し、単位矩形へ収める。 */
function expandToMin(r: HunterRegion, min: number): HunterRegion {
  const cx = r.x + r.w / 2
  const cy = r.y + r.h / 2
  const w = Math.min(1, Math.max(r.w, min))
  const h = Math.min(1, Math.max(r.h, min))
  const x = Math.max(0, Math.min(cx - w / 2, 1 - w))
  const y = Math.max(0, Math.min(cy - h / 2, 1 - h))
  return { x, y, w, h }
}

function overlapArea(a: HunterRegion, b: HunterRegion): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return Math.max(0, w) * Math.max(0, h)
}

function iou(a: HunterRegion, b: HunterRegion): number {
  const inter = overlapArea(a, b)
  const union = a.w * a.h + b.w * b.h - inter
  return union > 0 ? inter / union : 0
}

/** 小さいほうの枠のうち、もう片方と重なっている割合。 */
function containedShare(a: HunterRegion, b: HunterRegion): number {
  const smaller = Math.min(a.w * a.h, b.w * b.h)
  return smaller > 0 ? overlapArea(a, b) / smaller : 0
}

/** 見るべき点(focus。無ければ枠の中心)。 */
function spotOf(p: PlacedPoint): HunterPoint {
  return p.focus ?? { x: p.region.x + p.region.w / 2, y: p.region.y + p.region.h / 2 }
}

interface PlacedPoint {
  readonly kind: HunterDangerKind
  readonly region: HunterRegion
  readonly focus: HunterPoint | null
}

/** 同じ 1 本の横断歩道の、別の部分を囲んでいるか。 */
function isSameCrossing(a: PlacedPoint, b: PlacedPoint): boolean {
  if (![a.kind, b.kind].every((kind) => CROSSING_KINDS.includes(kind))) return false
  const sharedHeight = Math.min(a.region.y + a.region.h, b.region.y + b.region.h) - Math.max(a.region.y, b.region.y)
  return (
    sharedHeight > Math.min(a.region.h, b.region.h) * SAME_CROSSING_HEIGHT &&
    containedShare(a.region, b.region) > SAME_CROSSING_SHARE
  )
}

/**
 * 同じ場所の同じ危険か。子どもには「もう見つけた所に、もう 1 つある」と見えるので 1 つにまとめる。
 * 角と「歩道のない道」のように、枠が重なっても見る所と意味がちがうものは分けて残す。
 */
export function isSamePlace(a: PlacedPoint, b: PlacedPoint): boolean {
  const from = spotOf(a)
  const to = spotOf(b)
  const gap = Math.hypot(from.x - to.x, from.y - to.y)
  if (gap < SAME_SPOT_DISTANCE) return true
  const near = gap < SIMILAR_SPOT_DISTANCE
  const overlapping = iou(a.region, b.region) > IOU_DEDUP
  if (near && overlapping) return true
  if (isSameCrossing(a, b)) return true
  return areSimilarKinds(a.kind, b.kind) && (near || overlapping || containedShare(a.region, b.region) > CONTAINED_SHARE)
}

/**
 * AI の文(根拠・現地で確かめること・道のようす)を おうちの人むけに出してよいか検証する。
 * 英字混入・空・長すぎるものは出さない(null)。言い換えはしない。
 */
export function safeParentText(text: unknown, maxLength: number): string | null {
  if (typeof text !== "string") return null
  const trimmed = text.trim()
  if (trimmed.length === 0 || trimmed.length > maxLength) return null
  if (/[A-Za-z]/.test(trimmed)) return null
  return trimmed
}

export function safeEvidence(text: unknown): string | null {
  return safeParentText(text, MAX_EVIDENCE_LENGTH)
}

/** 道のようす。文が出せなくても、歩道・信号の読みとりは残す。 */
export function sanitizeScene(raw: RawScene | null): HunterScene | null {
  if (!raw) return null
  const detail = safeParentText(raw.detail, MAX_SCENE_LENGTH)
  return { sidewalk: raw.sidewalk, signal: raw.signal, detail }
}

function safeFocus(focus: unknown): HunterPoint | null {
  if (typeof focus !== "object" || focus === null) return null
  const { x, y } = focus as { x?: unknown; y?: unknown }
  if (typeof x !== "number" || typeof y !== "number") return null
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x: clamp01(x), y: clamp01(y) }
}

/** 並び順(優先度の高い順)を保ったまま、同じ場所の重複を落として limit 件までにする。 */
function withoutDuplicates<T extends PlacedPoint>(ranked: readonly T[], limit: number): T[] {
  return ranked.reduce<T[]>(
    (kept, item) => (kept.length >= limit || kept.some((k) => isSamePlace(k, item)) ? kept : [...kept, item]),
    [],
  )
}

/**
 * 1 回目の候補を、見直しに回せる形へ整える(枠を整え、確からしさの低いもの・同じ場所の重複を落とす)。
 * 並びは優先度の高い順。返す候補には必ず focus が入る。
 */
export function selectCandidates(raw: readonly RawDangerPoint[], limit: number): RawDangerPoint[] {
  const placed = raw.flatMap((point) => {
    const focus = safeFocus(point.focus)
    const region = usableRegion(point.region, focus)
    const confidence = clamp01(point.confidence ?? DEFAULT_CONFIDENCE)
    if (!region || confidence < DISPLAY_CONF_MIN) return []
    const severity = point.severity ?? SEVERITY_BY_KIND[point.kind]
    return [{ ...point, region: { ...region }, focus: { ...clampFocus(region, focus) }, severity, confidence }]
  })
  const ranked = placed.sort((a, b) => WEIGHT_BY_SEVERITY[b.severity] * b.confidence - WEIGHT_BY_SEVERITY[a.severity] * a.confidence)
  return withoutDuplicates(ranked, limit)
}

/**
 * 生の危険ポイント配列を、採点可能な HunterHazard[] と、同じ順の問題・おうちの人むけの根拠へ変換する。
 */
export function sanitizeDangerPoints(
  raw: readonly RawDangerPoint[],
  options: SanitizeOptions,
): SanitizeResult {
  // 1) 正規化(clamp/conf/severity/rank/文言) → 2) 面積&信頼度フィルタ
  const candidates: Candidate[] = []
  for (const [source, point] of raw.entries()) {
    const kind = point.kind
    const focus = safeFocus(point.focus)
    const region = usableRegion(point.region, focus)
    if (!region) continue

    const confidence = clamp01(
      typeof point.confidence === "number" ? point.confidence : DEFAULT_CONFIDENCE,
    )
    if (confidence < DISPLAY_CONF_MIN) continue

    const severity: RiskSeverity = point.severity ?? SEVERITY_BY_KIND[kind]
    candidates.push({
      source,
      kind,
      region,
      focus,
      evidence: safeEvidence(point.evidence),
      severity,
      confidence,
      rank: WEIGHT_BY_SEVERITY[severity] * confidence,
      thing: point.thing ?? null,
      // 生の AI の文を子どもへ出さない: 検証済みの子ども向け語彙(kidAccidentLabel)へ通してから保持する。
      // 未知語は generic な「交通事故」に丸められ、生の英語・専門語が漏れることはない。
      accidentLink:
        typeof point.accidentLink === "string" && point.accidentLink.trim().length > 0
          ? kidAccidentLabel(point.accidentLink.trim())
          : null,
    })
  }

  // 3) rank 降順 → 4) IoU 重複統合(高 rank を優先採用)
  const ranked = candidates.slice().sort((a, b) => b.rank - a.rank)
  const kept = withoutDuplicates(ranked, MAX_HAZARDS)

  // 5) 表示枠の最小サイズ膨張 → 6) 採点用の当たり枠(focus 中心・和集合の上限つき)
  //    → 7) 安定ID + 子どもに伝える文・問題・根拠
  const displayRegions = kept.map((cand) => expandToMin(cand.region, MIN_REGION))
  const zones = fitHitZones(
    kept.map((cand, i) => ({ region: displayRegions[i], focus: cand.focus })),
  )
  const hazards: HunterHazard[] = kept.map((cand, i) => ({
    id: `${options.sessionId}-${i}`,
    kind: cand.kind,
    type: KID_LABEL_BY_KIND[cand.kind],
    region: displayRegions[i],
    hitRegion: zones[i].hitRegion,
    focusPoint: zones[i].focusPoint,
    severity: cand.severity,
    // 場所のことばは、画面のマーカーと同じ点から作る(文と写真が食い違わない)
    kidExplanation: whyDangerous(cand.kind, zones[i].focusPoint, cand.region, cand.thing),
    safeAction: KID_ACTION_BY_KIND[cand.kind],
    confidence: cand.confidence,
    accidentLink: cand.accidentLink,
  }))
  // 同じ種類が 2 つあるときは、その種類の別の問題にする(並びの番号で選ぶと、1 番目と 3 番目が同じ問題になる)
  const quizzes = kept.map((cand, i) =>
    pickQuiz(cand.kind, options.sessionId, kept.slice(0, i).filter((k) => k.kind === cand.kind).length),
  )
  const notes = kept.map((cand, i) => ({ hazardId: hazards[i].id, evidence: cand.evidence }))

  return { hazards, quizzes, notes, sources: kept.map((cand) => cand.source) }
}

/**
 * 安全ポイント(逆モード)をサニタイズする。
 * - region 必須・最小サイズ膨張は危険ポイントと共通。面積上限のみ MAX_SAFE_AREA(横長対応)。
 *   この上限は「表示してよいか」の判定で、採点は危険と同じく focus 中心の小さい当たり枠で行う
 *   (表示枠のまま採点すると、横長の歩道・ガードレールで写真の大半が当たりになる)。
 * - 名前と説明は、種類ごとに確かめた言葉だけを使う。種類は safeKind → kidType の順で決める。
 * - 件数は MAX_SAFE_POINTS で打ち切り。
 */
export function sanitizeSafePoints(
  raw: readonly RawSafePoint[],
  options: SanitizeOptions,
): HunterSafePoint[] {
  const kept: { point: RawSafePoint; region: HunterRegion }[] = []
  for (const point of raw) {
    if (!point.region) continue
    const region = clampRegion(point.region)
    const area = region.w * region.h
    if (area < MIN_AREA || area > MAX_SAFE_AREA) continue
    kept.push({ point, region: expandToMin(region, MIN_REGION) })
    if (kept.length >= MAX_SAFE_POINTS) break
  }
  // 安全の工夫は「物」なので、細長い物は長い辺を残した帯を当たりにする(SAFE_HIT_PROFILE)
  const zones = fitHitZones(
    kept.map((k) => ({ region: k.region, focus: safeFocus(k.point.focus) })),
    SAFE_HIT_PROFILE,
  )
  return kept.map(({ point, region }, i) => {
    const safeKind = normalizeSafeKind(point.safeKind, point.kidType)
    const type = KID_SAFE_LABEL_BY_KIND[safeKind] ?? SAFE_POINT_LABEL
    return {
      id: `${options.sessionId}-safe-${i}`,
      type,
      region,
      hitRegion: zones[i].hitRegion,
      focusPoint: zones[i].focusPoint,
      kind: point.kind,
      safeKind,
      whyGood: whyGood(safeKind, zones[i].focusPoint, region),
    }
  })
}
