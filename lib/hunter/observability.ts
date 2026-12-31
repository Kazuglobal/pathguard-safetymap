// =============================================
// きけんハンター 観測性 (構造化ログ)
// AI失敗系をすべて 200/guide で吸収するため、HTTPステータスでは
// 障害を検知できない。fallbackReason を構造化ログに必ず残し、
// ai_error/parse_error 率のアラートを可能にする。
// =============================================

import type { HunterFallbackReason } from "@/lib/hunter/types"

/**
 * 解析がガイドモードへフォールバックした事実を記録する。
 * - 構造化 console.warn(常に)。テストから spy できるよう単一呼び出しに集約。
 * - Sentry が利用可能なら warning メッセージも送る(ai_error/parse_error 率の監視用)。
 *   未初期化/未導入でも無害(動的import + try/catch)。
 */
export function logAnalyzeFallback(
  reason: HunterFallbackReason,
  sessionId: string,
): void {
  console.warn(
    JSON.stringify({
      event: "hunter_analyze_fallback",
      reason,
      sessionId,
    }),
  )
  void reportToSentry(`hunter_analyze_fallback:${reason}`, { hunter_fallback_reason: reason }, sessionId)
}

/**
 * 2 回目の見直しが終わらず、1 回目の結果だけで危険を出した事実を記録する。
 * 画面は止まらないので、ここに残さないと、見直しが毎回失敗していても気づけない(的外れが増える)。
 */
export function logReviewMissing(sessionId: string): void {
  console.warn(JSON.stringify({ event: "hunter_review_missing", sessionId }))
  void reportToSentry("hunter_review_missing", {}, sessionId)
}

/**
 * 1 回目「さがす」の担当が片方だけ答えられず、写真の半分の観点だけで危険を出した事実を記録する。
 * 子どもにはふつうの結果に見えるので、ここに残さないと、横断や歩道を調べられていなくても気づけない。
 */
export function logSurveyMissing(surveys: readonly string[], sessionId: string): void {
  console.warn(JSON.stringify({ event: "hunter_survey_missing", surveys, sessionId }))
  void reportToSentry("hunter_survey_missing", { hunter_missing_survey: surveys.join(",") }, sessionId)
}

async function reportToSentry(
  message: string,
  tags: Readonly<Record<string, string>>,
  sessionId: string,
): Promise<void> {
  try {
    const Sentry = await import("@sentry/nextjs")
    Sentry.captureMessage?.(message, {
      level: "warning",
      tags: { feature: "hunter", ...tags },
      extra: { sessionId },
    })
  } catch {
    // Sentry 未初期化/未導入は無害(構造化ログは出ている)
  }
}
