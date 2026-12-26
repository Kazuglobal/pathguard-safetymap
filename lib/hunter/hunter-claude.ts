// =============================================
// きけんハンター 画像解析: Claude(Haiku 5.5)への依頼
// 解析は Claude を先に使い、キーが無い・画像を読めない・失敗したときは Gemini に切り替える
// (切り替えは vision-request.ts)。位置は Claude が得意なピクセル座標で受け、正規化座標へ直す。
// 失敗は throw せず null を返す。ログには失敗の種類だけを出す(画像・文面・鍵は出さない)。
// =============================================

import { callClaudeVision, type ClaudeEffort, type ClaudeUsage } from "@/lib/claude-vision"
import { extractHunterJson } from "@/lib/hunter/ai-json"
import { prepareClaudeImage, type ClaudeImage } from "@/lib/vision/claude-image"
import type { LabeledImage } from "@/lib/vision/labeled-image"

export type ClaudeHunterImage = ClaudeImage

/** Claude への 1 回の依頼の設定。 */
export interface ClaudeAskSettings {
  readonly maxTokens: number
  readonly timeoutMs: number
  /** 考える深さ(Haiku 5.5 の公式の調整つまみ)。 */
  readonly effort: ClaudeEffort
}

/** 1 回目「さがす」。時間切れのあとの Gemini と合わせても、解析全体の持ち時間(deadline.ts)に収まる。 */
export const CLAUDE_SURVEY_SETTINGS: ClaudeAskSettings = { maxTokens: 10_000, timeoutMs: 30_000, effort: "low" }
/**
 * 2 回目「見直す」。深く考えさせても正確さは変わらず、解析全体の待ち時間だけが延びた(長い 1 割で 28 秒 → 36 秒)ので「浅い」。
 * 見直しだけでいちばん長くかかった 25 秒に余裕を足した時間で打ち切り、Gemini に切り替える。
 */
export const CLAUDE_REVIEW_SETTINGS: ClaudeAskSettings = { maxTokens: 12_000, timeoutMs: 35_000, effort: "low" }

/** Claude で解析できる画像なら、送る形と Claude が見る大きさを返す。できなければ null。 */
export function prepareClaudeHunterImage(imageDataUrl: string): ClaudeHunterImage | null {
  return prepareClaudeImage(imageDataUrl)
}

function failureKind(err: unknown): string {
  const status = (err as { status?: unknown })?.status
  if (typeof status === "number") return `status ${status}`
  return err instanceof Error ? err.name : "unknown"
}

/**
 * Claude に解析させ、読み取った JSON を返す。読めない応答・失敗は null(呼び出し側が Gemini へ)。
 * prompt は image.pixelSize を書いたピクセル座標版を渡す。
 */
export async function askClaude(
  image: ClaudeHunterImage,
  prompt: string,
  settings: ClaudeAskSettings,
  /** 写真の一部を拡大した画像。 */
  extraImages: readonly LabeledImage[] = [],
  /**
   * 試すたびに 1 回呼ぶ。ok は答えが読めたか。断り・打ち切り・読めない答えは届いたトークン数で、
   * 応答が届く前の失敗(時間切れ・401/429/529・通信)はトークン 0 で渡す(Gemini の失敗と同じく件数を残す)。
   */
  onUsage?: (usage: ClaudeUsage & { readonly ok: boolean }) => void,
): Promise<unknown | null> {
  let usage: ClaudeUsage = { inputTokens: 0, outputTokens: 0 }
  const report = (ok: boolean) => {
    onUsage?.({ ...usage, ok })
  }
  let text: string
  try {
    text = await callClaudeVision({
      base64: image.base64,
      mediaType: image.mediaType,
      prompt,
      maxTokens: settings.maxTokens,
      timeoutMs: settings.timeoutMs,
      effort: settings.effort,
      ...(extraImages.length > 0 ? { extraImages } : {}),
      onUsage: (u) => {
        usage = u
      },
    })
  } catch (err) {
    console.warn(`[hunter] Claude analysis failed (${failureKind(err)}); falling back to Gemini`)
    report(false)
    return null
  }
  const extracted = extractHunterJson(text)
  if (!extracted.ok) {
    console.warn("[hunter] Claude returned unreadable JSON; falling back to Gemini")
    report(false)
    return null
  }
  report(true)
  return extracted.value
}
