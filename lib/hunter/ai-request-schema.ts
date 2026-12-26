// =============================================
// きけんハンター 専用AI リクエスト設定 (Gemini generationConfig)
// 低温度+構造化出力(responseSchema)で、的外れな検出・JSON崩れを構造的に減らす。
// hunter-ai.ts の関心(プロンプト文面/オーケストレーション)から分離する。
// =============================================

import { KID_DANGER_KINDS } from "@/lib/hunter/kid-copy"
import { HUNTER_SAFE_KINDS } from "@/lib/hunter/safe-kinds"
import { SURVEY_KINDS, type SurveyTheme } from "@/lib/hunter/survey-prompt"
import type { GeminiVisionGenerationConfig } from "@/lib/gemini-hazard"

/**
 * AI に出させる座標の形式。
 * - "box2d": Gemini が学習で慣れた box_2d [ymin,xmin,ymax,xmax] と focus [y,x](0〜1000の整数)。既定。
 * - "region": 旧形式の {x,y,w,h}(0〜1)。比較・切り戻し用。
 * パーサ(ai-schema.ts)はどちらの形式も読むので、ここを切り替えるだけで戻せる。
 */
export type HunterCoordFormat = "box2d" | "region"
export const HUNTER_COORD_FORMAT: HunterCoordFormat = "box2d"

const regionSchema = {
  type: "OBJECT",
  properties: {
    x: { type: "NUMBER" },
    y: { type: "NUMBER" },
    w: { type: "NUMBER" },
    h: { type: "NUMBER" },
  },
  required: ["x", "y", "w", "h"],
}

/** box_2d / focus は整数の配列(長さは zod 側で確かめる。minItems には頼らない)。 */
const intArraySchema = { type: "ARRAY", items: { type: "INTEGER" } }
const crossingSignalSchema = { type: "BOOLEAN", nullable: true } as const

/** 全景で先に確認する位置関係。carPaths と同じく観察用で、判定には候補ごとの回答だけを使う。 */
const signalMapSchema = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: {
      entryCrossing: { type: "STRING" },
      stopLine: { type: "STRING" },
      crossStreet: { type: "STRING" },
      exitCrossing: { type: "STRING" },
      light: { type: "STRING" },
    },
    propertyOrdering: ["entryCrossing", "stopLine", "crossStreet", "exitCrossing", "light"],
  },
} as const

/** 座標の形式ごとの properties・生成順。 */
function coordFields(format: HunterCoordFormat): {
  properties: Record<string, unknown>
  keys: string[]
} {
  if (format === "region") return { properties: { region: regionSchema }, keys: ["region"] }
  // focus を先に書かせる(先に見るべき1点を決め、そのまわりだけを囲ませる)。枠が先だと物の全体を囲みやすい。
  return { properties: { focus: intArraySchema, box_2d: intArraySchema }, keys: ["focus", "box_2d"] }
}

/** 位置の必須項目。focus は required に入れない(無ければ枠の中心で採点できる。拒否時の故障半径を小さくする)。 */
function boxKeyOf(format: HunterCoordFormat): string {
  return format === "region" ? "region" : "box_2d"
}

function buildSafePointSchema(format: HunterCoordFormat) {
  // 安全の工夫も focus のまわりで採点する(あんぜん さがし)。旧形式では focus を求めない。
  const coords = coordFields(format)
  return {
    type: "OBJECT",
    properties: { safeKind: { type: "STRING", enum: [...HUNTER_SAFE_KINDS] }, ...coords.properties },
    // 何の工夫かを先に書かせてから位置を出させる。properties のキーと完全に一致させる(ずれると 400 になる)。
    propertyOrdering: ["safeKind", ...coords.keys],
  }
}

/** 先に書き出させる「見えたこと」(担当ごと。write-before-answer)。 */
const SCENE_SCHEMA_BY_THEME = {
  hidden: {
    type: "OBJECT",
    properties: {
      standing: { type: "STRING" },
      hidden: { type: "ARRAY", items: { type: "STRING" } },
      carPaths: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["hidden", "carPaths"],
    propertyOrdering: ["standing", "hidden", "carPaths"],
  },
  path: {
    type: "OBJECT",
    properties: {
      signalMap: signalMapSchema,
      standing: { type: "STRING" },
      sidewalk: { type: "STRING", enum: ["separated", "narrow", "none", "unknown"] },
      signal: { type: "BOOLEAN" },
      carPaths: { type: "ARRAY", items: { type: "STRING" } },
      detail: { type: "STRING" },
    },
    required: ["sidewalk", "signal", "carPaths"],
    propertyOrdering: ["signalMap", "standing", "sidewalk", "signal", "carPaths", "detail"],
  },
} as const

/** 1 回目「さがす」の応答(担当ごと)。 */
export function buildSurveyResponseSchema(theme: SurveyTheme, format: HunterCoordFormat = HUNTER_COORD_FORMAT) {
  const coords = coordFields(format)
  const withSafePoints = theme === "path"
  return {
    type: "OBJECT",
    properties: {
      imageUsable: { type: "BOOLEAN" },
      scene: SCENE_SCHEMA_BY_THEME[theme],
      dangerPoints: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            evidence: { type: "STRING" },
            ...(theme === "path" ? { signalControlsCrossing: crossingSignalSchema } : {}),
            kind: { type: "STRING", enum: [...SURVEY_KINDS[theme]] },
            ...coords.properties,
            severity: { type: "STRING", enum: ["high", "medium", "low"] },
            confidence: { type: "NUMBER" },
          },
          required: ["kind", boxKeyOf(format), "severity", "confidence"],
          propertyOrdering: [
            "evidence", ...(theme === "path" ? ["signalControlsCrossing"] : []), "kind", ...coords.keys, "severity", "confidence",
          ],
        },
      },
      ...(withSafePoints ? { safePoints: { type: "ARRAY", items: buildSafePointSchema(format) } } : {}),
    },
    required: ["imageUsable", "dangerPoints"],
    // 見えたこと → 危険 → 工夫 の順に書かせる(見てから答える)。properties のキーと完全に一致させる。
    propertyOrdering: ["imageUsable", "scene", "dangerPoints", ...(withSafePoints ? ["safePoints"] : [])],
  }
}

/** 2 回目「見直す」の応答。見えたこと → 残すか → 種類・見るべき点 → 書くこと の順に書かせる。 */
export function buildReviewResponseSchema() {
  return {
    type: "OBJECT",
    properties: {
      signalMap: signalMapSchema,
      points: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            id: { type: "INTEGER" },
            check: { type: "STRING" },
            keep: { type: "BOOLEAN" },
            signalControlsCrossing: crossingSignalSchema,
            kind: { type: "STRING", enum: [...KID_DANGER_KINDS] },
            focus: intArraySchema,
            severity: { type: "STRING", enum: ["high", "medium", "low"] },
            confidence: { type: "NUMBER" },
            thing: { type: "STRING" },
            evidence: { type: "STRING" },
            onSite: { type: "STRING" },
            accidentLink: { type: "STRING", nullable: true },
          },
          // keep=false のときは残りを書かせないので、必須は 3 つだけ。
          required: ["id", "check", "keep"],
          propertyOrdering: [
            "id", "check", "keep", "signalControlsCrossing", "kind", "focus", "severity", "confidence",
            "thing", "evidence", "onSite", "accidentLink",
          ],
        },
      },
    },
    required: ["points"],
    propertyOrdering: ["signalMap", "points"],
  } as const
}

/**
 * Gemini を 1 回呼ぶ時間の上限(初回 / 再試行・再出力)。
 * 全体は解析の持ち時間(deadline.ts)がさらに抑えるので、上流が止まっても子どもを待たせ続けない。
 */
export const HUNTER_VISION_TIMEOUT_MS = 35_000
export const HUNTER_VISION_RETRY_TIMEOUT_MS = 20_000

/**
 * 専用ハンターAI呼び出しの generationConfig。
 * - temperature は送らない(Gemini 3.6 Flash から指定できない。公式の案内どおり外す)。
 * - responseMimeType+responseSchema で構造化出力を強制し、JSON崩れ(parse_error)を構造的に減らす。
 * - 万一 API がこの設定を拒否しても、呼び出し側(vision-request.ts)が失敗として受け止め、guide モードへ落ちる。
 */
export function buildHunterGenerationConfig(
  responseSchema: Record<string, unknown>,
  timeoutMs: number = HUNTER_VISION_TIMEOUT_MS,
): GeminiVisionGenerationConfig {
  return { responseMimeType: "application/json", responseSchema, timeoutMs }
}
