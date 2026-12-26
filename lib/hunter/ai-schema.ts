// =============================================
// きけんハンター 生AI出力スキーマ (zod) — 関心分離
// 専用ハンターAIが返す「生の」JSONをここで検証する。
// - トップレベルは1フィールドの型崩れで全滅させない(付随フィールドは
//   各々 .catch で握りつぶし、dangerPoints を巻き添えにしない)。
// - 未知 kind は "other" に矯正。
// - danger point の必須は region のみ。severity/confidence/名前などの
//   型崩れは .catch で undefined 化し、点そのものは保持する(sanitize が
//   kind 既定の severity と、確かめた子ども文・クイズで補完する)。写真に置けない
//   (region 不正)点だけをドロップする。
// types.ts はこの生AI型に依存しない(ドメイン型と分離)。
// =============================================

import { z } from "zod"

import {
  KID_DANGER_KINDS,
  normalizeKind,
  type HunterDangerKind,
} from "@/lib/hunter/kid-copy"
import type { RiskSeverity } from "@/lib/hazard-game-types"
import { normalizeNativeCoords } from "@/lib/hunter/box2d"
import type { HunterSidewalk } from "@/lib/hunter/types"
import type { ImageSize } from "@/lib/vision/image-size"
import { pixelBoxToRegion, pixelPointToNormalized } from "@/lib/vision/pixel-coords"

// ---- 生AI型 (strictNullChecks:false 環境では z.infer が緩むため明示interface) ----

export interface RawAiRegion {
  x: number
  y: number
  w: number
  h: number
}

export interface RawDangerPoint {
  /** 生成時に最初に書かせる根拠(分析・eval採取用。表示系は読まない)。 */
  evidence?: string
  /** この横断を信号が制御しているか。対応が分からなければ null、未回答なら undefined。 */
  signalControlsCrossing?: boolean | null
  kind: HunterDangerKind
  region: RawAiRegion
  /** いちばん見るべき 1 点(正規化座標)。無い・壊れていれば undefined。 */
  focus?: { x: number; y: number }
  severity?: RiskSeverity
  confidence?: number
  /** 原因の物の短い名前(子どもの文に組みこむ。使えるかは kid-phrases.ts が確かめる)。 */
  thing?: string
  accidentLink?: string | null
}

export interface RawSafePoint {
  kind?: HunterDangerKind
  kidType?: string
  region?: RawAiRegion
  /** 工夫の種類(未知・欠落は sanitize が kidType から推定)。 */
  safeKind?: string
  /** その工夫の上で いちばん分かりやすい 1 点(正規化座標)。 */
  focus?: { x: number; y: number }
}

/** 1 回目に先に書かせた「道のようす」。文は sanitize で検証してから使う。 */
export interface RawScene {
  sidewalk: HunterSidewalk
  signal: boolean | null
  detail?: string
}

export interface ValidatedHunterResponse {
  imageUsable: boolean
  scene: RawScene | null
  dangerPoints: RawDangerPoint[]
  safePoints: RawSafePoint[]
  noHazardFollow: string | null
}

/**
 * 2 回目「見直す」の 1 件。keep=false のときは残りが無い。位置・種類が壊れていれば undefined。
 * focus は、見せた画像(拡大があれば拡大した画像、無ければ写真全体)の中での 0..1 の位置。
 */
export interface RawReviewPoint extends Omit<RawDangerPoint, "kind" | "region"> {
  /** 候補の番号(1 から)。 */
  id: number
  keep: boolean
  kind?: HunterDangerKind
  /** おうちの人むけ: 実際の道で確かめるとよいこと。 */
  onSite?: string
}

// ---- zod スキーマ ----

const zNum = z.coerce.number().finite()
const zKind = z.preprocess((v) => normalizeKind(v), z.enum(KID_DANGER_KINDS))
const crossingSignalSchema = z.boolean().nullable().optional().catch(undefined)

const regionSchema = z.object({ x: zNum, y: zNum, w: zNum, h: zNum })

// 大文字/前後空白の severity("High"・" medium ")も拾う。未知値・非文字列は
// undefined へ倒し、点を落とさない(sanitize が kind 既定 severity で補完)。
const severitySchema = z
  .preprocess(
    (v) => (typeof v === "string" ? v.trim().toLowerCase() : undefined),
    z.enum(["high", "medium", "low"]).optional(),
  )
  .catch(undefined)

// "true"/"false"(文字列)や 0/1 も真偽へ寄せる。判別不能は undefined
// (= 呼び出し側で既定 true。「使えない」と誤断定しない)。
const imageUsableSchema = z
  .preprocess((v) => {
    if (typeof v === "boolean") return v
    if (typeof v === "string") {
      const s = v.trim().toLowerCase()
      if (s === "true" || s === "1" || s === "yes") return true
      if (s === "false" || s === "0" || s === "no") return false
    }
    return undefined
  }, z.boolean().optional())
  .catch(undefined)

/** 座標値を数値へ寄せる(文字列 "400" も拾う)。数値化できなければ null。 */
function toFiniteNumber(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}

/**
 * 0〜100 / 0〜1000スケール座標の混入をサルベージする(Gemini 2.5系はネイティブ検出訓練の癖で
 * 0〜1指示でも別スケールを返すことがある)。そのまま通すと clampRegion(sanitize)が
 * x→1・w→0 に潰し、全ポイントが MIN_AREA 未満で脱落 → guide(empty) へ全滅する。
 * 2値以上が1.5を超える場合だけ同一スケールの出力とみなし、最大値が100以下なら100、
 * 1000以下なら1000でスケール値だけを割る。正規化値との混在は0〜1値を保持する。
 * 単独の外れ値・負数・1000超は推測変換せず、既存の安全側フィルタに委ねる。
 * region 欠落・数値化不能は素通しし、既存スキーマの判定(要素ドロップ)に委ねる。
 * イミュータブル: 入力オブジェクトは変更せず新オブジェクトを返す。
 */
// export: 単体テスト(ai-schema.test.ts)用。
export function salvageRegionScale(point: unknown): unknown {
  if (typeof point !== "object" || point === null) return point
  const region = (point as { region?: unknown }).region
  if (typeof region !== "object" || region === null) return point
  const r = region as { x?: unknown; y?: unknown; w?: unknown; h?: unknown }
  const x = toFiniteNumber(r.x)
  const y = toFiniteNumber(r.y)
  const w = toFiniteNumber(r.w)
  const h = toFiniteNumber(r.h)
  if (x === null || y === null || w === null || h === null) return point
  const values = [x, y, w, h]
  if (values.some((value) => value < 0)) return point
  const scaledValues = values.filter((value) => value > 1.5)
  if (scaledValues.length < 2) return point
  const maxValue = Math.max(...scaledValues)
  const divisor = maxValue <= 100 ? 100 : maxValue <= 1000 ? 1000 : null
  if (divisor === null) return point
  const normalize = (value: number): number => (value > 1.5 ? value / divisor : value)
  return {
    ...(point as Record<string, unknown>),
    region: { x: normalize(x), y: normalize(y), w: normalize(w), h: normalize(h) },
  }
}

const pointSchema = z.object({ x: zNum, y: zNum })

/** Gemini ネイティブの box_2d/focus を正規化してから、旧形式 region のスケール救済へ回す。 */
function preprocessCoords(point: unknown): unknown {
  return salvageRegionScale(normalizeNativeCoords(point))
}

// danger point の必須は region のみ(box_2d は preprocess で region へ直る)。付随フィールドは
// .catch で型崩れを undefined 化し、点そのものは保持する(sanitize が既定値・子ども文で補完)。
const dangerPointSchema = z.preprocess(preprocessCoords, z.object({
  // 分析用。HunterHazard へは入れず、検証してから おうちの人むけの parentNotes にだけ出す。
  evidence: z.string().optional().catch(undefined),
  signalControlsCrossing: crossingSignalSchema,
  kind: zKind,
  region: regionSchema,
  focus: pointSchema.optional().catch(undefined),
  severity: severitySchema,
  confidence: zNum.optional().catch(undefined),
  thing: z.string().optional().catch(undefined),
  accidentLink: z.string().nullable().optional().catch(undefined),
}))

const safePointSchema = z.preprocess(preprocessCoords, z.object({
  kind: zKind.optional().catch(undefined),
  kidType: z.string().optional().catch(undefined),
  region: regionSchema.optional().catch(undefined),
  safeKind: z.string().optional().catch(undefined),
  focus: pointSchema.optional().catch(undefined),
}))

// 道のようすは材料と大人向けの説明にだけ使う。どの項目が壊れていても、はっきりしない扱いにする。
const sceneSchema = z.object({
  sidewalk: z.enum(["separated", "narrow", "none", "unknown"]).catch("unknown"),
  signal: imageUsableSchema,
  detail: z.string().optional().catch(undefined),
})

/** 2 回目の 1 件。番号と残すかどうかだけが必須で、ほかは壊れていても 1 回目の値で補える。 */
const reviewPointSchema = z.preprocess(preprocessCoords, z.object({
  id: z.coerce.number().int().min(1),
  keep: imageUsableSchema,
  signalControlsCrossing: crossingSignalSchema,
  kind: z.enum(KID_DANGER_KINDS).optional().catch(undefined),
  focus: pointSchema.optional().catch(undefined),
  severity: severitySchema,
  confidence: zNum.optional().catch(undefined),
  evidence: z.string().optional().catch(undefined),
  onSite: z.string().optional().catch(undefined),
  thing: z.string().optional().catch(undefined),
  accidentLink: z.string().nullable().optional().catch(undefined),
}))

// 付随フィールド1つの型崩れで dangerPoints を巻き添えにしないよう、
// 各フィールドを独立に .catch する(version など未使用キーは自然に無視)。
const topSchema = z.object({
  imageUsable: imageUsableSchema,
  scene: sceneSchema.optional().catch(undefined),
  dangerPoints: z.array(z.unknown()).optional().catch([]),
  safePoints: z.array(z.unknown()).optional().catch([]),
  noHazardFollow: z.string().nullable().optional().catch(null),
})

export interface ValidateHunterOptions {
  /**
   * 位置をピクセル座標(box = [x1,y1,x2,y2] / focus = [x,y])で受けたときの、AI が見た画像の大きさ。
   * Claude で解析したときに渡す(Gemini の box_2d / 旧 region はこれ無しで読む)。
   */
  readonly pixelSize?: ImageSize
}

/** ピクセル座標の box / focus を、正規化の region / focus へ入れ直す(入力は変えない)。 */
function fromPixelCoords(point: unknown, size: ImageSize): unknown {
  if (typeof point !== "object" || point === null || !("box" in point)) return point
  const { box, focus, ...rest } = point as Record<string, unknown>
  const region = pixelBoxToRegion(box, size)
  const normalizedFocus = focus === undefined ? null : pixelPointToNormalized(focus, size)
  return { ...rest, ...(region ? { region } : {}), ...(normalizedFocus ? { focus: normalizedFocus } : {}) }
}

function withPixelCoords(raw: unknown, size: ImageSize | undefined): unknown {
  if (!size || typeof raw !== "object" || raw === null) return raw
  const r = raw as Record<string, unknown>
  const map = (list: unknown) => (Array.isArray(list) ? list.map((p) => fromPixelCoords(p, size)) : list)
  return { ...r, dangerPoints: map(r.dangerPoints), safePoints: map(r.safePoints) }
}

/**
 * 生AI応答を検証して、可能な限り救い出した構造を返す。
 * - imageUsable は欠落・判別不能時 true(=「使えない」と誤断定しない)。
 * - 付随フィールドの型崩れ(stringy imageUsable / 数値 version 等)で
 *   dangerPoints 全体を巻き添えにしない。
 * - dangerPoints/safePoints は要素単位 safeParse。region を復元できない
 *   要素だけをドロップし、severity 等の破損は保持したまま後段へ渡す。
 */
export function validateHunterResponse(raw: unknown, options: ValidateHunterOptions = {}): ValidatedHunterResponse {
  const top = topSchema.safeParse(withPixelCoords(raw, options.pixelSize))
  if (!top.success) {
    return { imageUsable: true, scene: null, dangerPoints: [], safePoints: [], noHazardFollow: null }
  }

  const data = top.data
  const dangerPoints: RawDangerPoint[] = []
  for (const candidate of data.dangerPoints ?? []) {
    const parsed = dangerPointSchema.safeParse(candidate)
    if (parsed.success) dangerPoints.push(parsed.data as RawDangerPoint)
  }

  const safePoints: RawSafePoint[] = []
  for (const candidate of data.safePoints ?? []) {
    const parsed = safePointSchema.safeParse(candidate)
    if (parsed.success) safePoints.push(parsed.data as RawSafePoint)
  }

  return {
    imageUsable: data.imageUsable ?? true,
    scene: data.scene ? { sidewalk: data.scene.sidewalk, signal: data.scene.signal ?? null, detail: data.scene.detail } : null,
    dangerPoints,
    safePoints,
    noHazardFollow: data.noHazardFollow ?? null,
  }
}

/** 見直しの応答を読むときの、候補ごとの画像の大きさ(ピクセル座標で受ける Claude のときだけ使う)。 */
export interface ValidateReviewOptions extends ValidateHunterOptions {
  /** cropSizes[i] = 候補 i+1 の拡大した画像の大きさ。拡大が無ければ null。 */
  readonly cropSizes?: readonly (ImageSize | null)[]
}

/** 見せた画像の大きさを、これより大きくはみ出た点は「別の画像の座標」とみなす(割合)。 */
const REVIEW_FOCUS_OVERFLOW = 0.02

/** ピクセル座標の focus を、その候補に見せた画像の大きさで 0..1 に直す。別の画像の座標なら focus なしにする。 */
function reviewFocusFromPixels(candidate: unknown, options: ValidateReviewOptions): unknown {
  if (!options.pixelSize || typeof candidate !== "object" || candidate === null) return candidate
  const { focus, ...rest } = candidate as Record<string, unknown>
  const size = options.cropSizes?.[Number(rest.id) - 1] ?? options.pixelSize
  const point = focus === undefined ? null : pixelPointToNormalized(focus, size, REVIEW_FOCUS_OVERFLOW)
  return { ...rest, ...(point ? { focus: point } : {}) }
}

/**
 * 2 回目「見直す」の応答を検証する。番号か keep が読めない要素だけを落とし、同じ番号は最初の 1 件を使う。
 * points の配列そのものが無いときは null(=見直しに失敗した扱い)。
 */
export function validateReviewResponse(raw: unknown, options: ValidateReviewOptions = {}): RawReviewPoint[] | null {
  const points = (raw as { points?: unknown } | null)?.points
  if (!Array.isArray(points)) return null
  const byId = new Map<number, RawReviewPoint>()
  for (const candidate of points) {
    const parsed = reviewPointSchema.safeParse(reviewFocusFromPixels(candidate, options))
    if (!parsed.success || typeof parsed.data.keep !== "boolean") continue
    if (!byId.has(parsed.data.id)) byId.set(parsed.data.id, parsed.data as RawReviewPoint)
  }
  return [...byId.values()]
}
