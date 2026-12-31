// =============================================
// きけんハンター 画像解析の 1 回ぶんの依頼
// Claude(Haiku 5.5)を先に使い、キーが無い・画像を読めない・失敗したときは Gemini に切り替える。
// 「さがす」(1 回目)と「見直す」(2 回目)が同じ部品を使う。依頼文・応答の形・読み方だけを差し替える。
// 座標の形は AI ごとに得意なものを使う(lib/hunter/prompt-coords.ts)。
// どんな失敗も throw せず、理由を返す(呼び出し側がガイドモードや 1 回目の結果へ落とす)。
// =============================================

import { callGeminiVision, type GeminiVisionGenerationConfig } from "@/lib/gemini-hazard"
import { REALTIME_VISION_DEFAULT_MODEL } from "@/lib/gemini-util"
import { extractHunterJson } from "@/lib/hunter/ai-json"
import {
  buildHunterGenerationConfig,
  HUNTER_COORD_FORMAT,
  HUNTER_VISION_RETRY_TIMEOUT_MS,
  HUNTER_VISION_TIMEOUT_MS,
} from "@/lib/hunter/ai-request-schema"
import type { ValidateHunterOptions } from "@/lib/hunter/ai-schema"
import type { Deadline } from "@/lib/hunter/deadline"
import { askClaude, prepareClaudeHunterImage, type ClaudeAskSettings } from "@/lib/hunter/hunter-claude"
import type { HunterPromptCoords } from "@/lib/hunter/prompt-coords"
import type { LabeledImage } from "@/lib/vision/labeled-image"

/**
 * AI を 1 回呼んだ記録(使用量のログ用)。
 * ok: Gemini は呼び出しが文字を返したか、Claude は答えが読めたか(読めなければ Gemini へ切り替える)。
 * 失敗しても応答が届いていれば課金されるので、トークン数はそのまま入れる。
 */
export interface HunterAiUsage {
  readonly provider: "anthropic" | "gemini"
  /** Claude のときのモデル名(Gemini はルートが解決したモデル名を使う)。 */
  readonly model?: string
  readonly inputTokens: number
  readonly outputTokens: number
  readonly ok: boolean
}

export type UsageSink = ((usage: HunterAiUsage) => void) | undefined

/** 使用量の記録が失敗しても、解析は止めない。 */
export function safeUsageSink(onUsage: ((usage: HunterAiUsage) => void) | undefined): UsageSink {
  if (!onUsage) return undefined
  return (usage) => {
    try {
      onUsage(usage)
    } catch (err) {
      console.warn(`[hunter] usage log failed (${err instanceof Error ? err.name : "error"})`)
    }
  }
}

/** 1 回ぶんの依頼の中身。 */
export interface VisionAsk<T> {
  readonly prompt: (coords: HunterPromptCoords) => string
  /** Gemini の responseSchema。 */
  readonly geminiSchema: Record<string, unknown>
  /** 読んだ JSON を使える形にする。必要な一覧が無いなど使えない答えは null(読めない答えと同じに扱う)。 */
  readonly parse: (json: unknown, options: ValidateHunterOptions) => T | null
  readonly claude: ClaudeAskSettings
  /** Gemini の考える深さ。省略時はモデルの既定。 */
  readonly geminiThinking?: GeminiVisionGenerationConfig["thinkingLevel"]
  /** 写真の一部を拡大した画像。写真のあとに、見出しつきでこの順に送る。 */
  readonly extraImages?: readonly LabeledImage[]
}

export type VisionFailure = "ai_error" | "parse_error"

/** 結果。単一形状(strictNullChecks:false のため判別共用体は絞れない)。 */
export interface VisionAnswer<T> {
  readonly value?: T
  readonly failure?: VisionFailure
  /** Claude で答えたときのモデル名(Gemini のときは無し)。 */
  readonly model?: string
}

export interface VisionOptions {
  readonly deadline: Deadline
  readonly onUsage?: UsageSink
  /** 一時的な失敗の再試行・読めない JSON の再出力をしてよいか。 */
  readonly allowRetry: boolean
  /** Claude を試さない(直前の依頼で Claude が使えなかったとき)。 */
  readonly skipClaude?: boolean
}

const RETRY_SUFFIX =
  "\n\n前回の出力はJSONとして読み取れませんでした。説明・前置き・コードフェンスを一切付けず、有効なJSONオブジェクトだけを出力してください。"

/** 一時的失敗の再試行前バックオフ(429/過負荷の即時再試行を避けつつ、合計レイテンシは有界)。 */
const RETRY_BACKOFF_MS = 400
/** 残りがこれより短ければ、新しい呼び出しを始めない。 */
const MIN_CALL_MS = 6_000

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Gemini呼び出しの失敗が「再試行で回復し得る一時的失敗」かを判定する。
 * callGeminiVision は構造化エラーを投げないため、例外メッセージから分類する。
 * 429(レート超過)/5xx(サーバ過負荷)/空candidates/ネットワーク瞬断のみ true。
 * 400/401/403 や画像不正など「再試行しても直らない」失敗は false を返し、無駄な待ち時間を作らない。
 */
export function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "")
  const status = msg.match(/failed:\s*(\d{3})/)
  if (status) {
    const code = Number(status[1])
    return code === 429 || code >= 500
  }
  if (/did not contain text output/i.test(msg)) return true // 空candidates
  if (/fetch failed|Failed to fetch|ECONNRESET|ETIMEDOUT|EAI_AGAIN/i.test(msg)) return true
  // AbortSignal.timeout による打ち切り(TimeoutError/AbortError)。短い予算で 1 回だけ再試行する。
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) return true
  if (/TimeoutError|operation was aborted|signal is aborted/i.test(msg)) return true
  return false // 不明・入力起因は保守的に再試行しない
}

/** 依頼の形(指定の値やスキーマ)を断られたか。同じ形で頼み直しても通らない。 */
function isRejectedRequest(err: unknown): boolean {
  return err instanceof Error && /failed:\s*400\b/.test(err.message)
}

/** Gemini を 1 回呼び、成否にかかわらず使用量を 1 件渡す(届かなかった呼び出しはトークン 0)。 */
async function callGeminiOnce(
  image: string,
  prompt: string,
  config: GeminiVisionGenerationConfig,
  onUsage: UsageSink,
): Promise<string> {
  if (!onUsage) return callGeminiVision(image, prompt, config, REALTIME_VISION_DEFAULT_MODEL)
  let usage = { inputTokens: 0, outputTokens: 0 }
  let text: string
  try {
    text = await callGeminiVision(image, prompt, config, REALTIME_VISION_DEFAULT_MODEL, (u) => {
      usage = u
    })
  } catch (err) {
    onUsage({ provider: "gemini", ...usage, ok: false })
    throw err
  }
  onUsage({ provider: "gemini", ...usage, ok: true })
  return text
}

/**
 * Gemini に依頼する。一時的失敗は 1 回だけ再試行し、読めない JSON は 1 回だけ出し直させる。
 * 依頼の形を断られたら(400)、無くても答えられる指定(スキーマ・考える深さ)を外して 1 回だけやり直す。
 * ふだんは Claude が答えるので、窓口の仕様とずれても、Claude が止まるまで気づけないため。
 * どの呼び出しも残り時間の中に収め、足りなければ始めない。
 */
async function askGemini<T>(image: string, ask: VisionAsk<T>, options: VisionOptions): Promise<VisionAnswer<T>> {
  const { deadline, onUsage, allowRetry } = options
  const prompt = ask.prompt(HUNTER_COORD_FORMAT)
  // 答えの形は依頼文にも書いてあるので、スキーマが無くても読める JSON が返る
  let withOptions = true
  const configFor = (wantMs: number): GeminiVisionGenerationConfig | null => {
    const timeoutMs = deadline.allow(wantMs, MIN_CALL_MS)
    if (timeoutMs === null) return null
    const { responseSchema, ...base } = buildHunterGenerationConfig(ask.geminiSchema, timeoutMs)
    return {
      ...base,
      ...(withOptions ? { responseSchema } : {}),
      ...(withOptions && ask.geminiThinking ? { thinkingLevel: ask.geminiThinking } : {}),
      ...(ask.extraImages?.length ? { extraImages: ask.extraImages } : {}),
    }
  }

  let text: string
  try {
    const first = configFor(HUNTER_VISION_TIMEOUT_MS)
    if (!first) return { failure: "ai_error" }
    text = await callGeminiOnce(image, prompt, first, onUsage)
  } catch (err) {
    withOptions = !isRejectedRequest(err)
    if (!allowRetry || (withOptions && !isRetryableGeminiError(err))) return { failure: "ai_error" }
    if (withOptions) await sleep(RETRY_BACKOFF_MS)
    else console.warn("[hunter] Gemini rejected the request (400); retrying without schema and thinking level")
    // 断りはすぐ返るので、形を変えたやり直しには初回と同じ時間を使う
    const again = configFor(withOptions ? HUNTER_VISION_RETRY_TIMEOUT_MS : HUNTER_VISION_TIMEOUT_MS)
    if (!again) return { failure: "ai_error" }
    try {
      text = await callGeminiOnce(image, prompt, again, onUsage)
    } catch {
      return { failure: "ai_error" }
    }
  }

  let extracted = extractHunterJson(text)
  if (!extracted.ok && allowRetry) {
    const again = configFor(HUNTER_VISION_RETRY_TIMEOUT_MS)
    if (again) {
      try {
        extracted = extractHunterJson(await callGeminiOnce(image, prompt + RETRY_SUFFIX, again, onUsage))
      } catch {
        return { failure: "ai_error" }
      }
    }
  }
  const value = extracted.ok ? ask.parse(extracted.value, {}) : null
  return value === null ? { failure: "parse_error" } : { value }
}

/** Claude を先に試し、使えなければ Gemini に切り替えて 1 回ぶんの答えを返す。 */
export async function askVision<T>(image: string, ask: VisionAsk<T>, options: VisionOptions): Promise<VisionAnswer<T>> {
  const claudeImage = options.skipClaude ? null : prepareClaudeHunterImage(image)
  if (claudeImage) {
    const timeoutMs = options.deadline.allow(ask.claude.timeoutMs, MIN_CALL_MS)
    if (timeoutMs !== null) {
      const { onUsage } = options
      const json = await askClaude(
        claudeImage,
        ask.prompt({ pixels: claudeImage.pixelSize }),
        { ...ask.claude, timeoutMs },
        ask.extraImages ?? [],
        onUsage ? (u) => onUsage({ provider: "anthropic", model: claudeImage.model, ...u }) : undefined,
      )
      if (json !== null) {
        const value = ask.parse(json, { pixelSize: claudeImage.pixelSize })
        if (value !== null) return { value, model: claudeImage.model }
        console.warn("[hunter] Claude answered without the expected list; falling back to Gemini")
      }
    }
  }
  return askGemini(image, ask, options)
}
