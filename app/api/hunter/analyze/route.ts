import { NextRequest, NextResponse } from "next/server"

import { getActor } from "@/lib/auth/actor"
import { isDemoAccountEmail } from "@/lib/auth/demo-account"
import { saveHunterPhoto } from "@/lib/db/repos/hunter.repo"
import { fetchNearbyAccidentStats } from "@/lib/traffic-accident/server"
import { buildAccidentSummary } from "@/lib/hunter/accident-context"
import { analyzeHunterImage, type HunterAiUsage } from "@/lib/hunter/hunter-ai"
import { imagesCropperFor } from "@/lib/hunter/photo-crop"
import { AI_CALLS_PER_ANALYSIS } from "@/lib/hunter/survey-prompt"
import { logApiUsage } from "@/lib/api-usage-logger"
import { calculateCost } from "@/lib/api-cost-calculator"
import { MAX_HAZARD_ANALYSIS_BODY_BYTES } from "@/lib/hazard-game-request"
import { readBoundedJsonObject } from "@/lib/read-bounded-json"
import { buildGuideMode } from "@/lib/hunter/fallback-hazards"
import { putAnswerKey } from "@/lib/hunter/answer-cache"
import { toCachedHazardKey } from "@/lib/hunter/answer-key"
import { HUNTER_RULES_VERSION } from "@/lib/hunter/explore-replay"
import { logAnalyzeFallback, logReviewMissing, logSurveyMissing } from "@/lib/hunter/observability"
import { parseAnalyzeBody } from "@/lib/hunter/validation"
import {
  createPhotoSignedUrl,
  deletePhotoObjects,
  uploadMaskedPhoto,
} from "@/lib/hunter/storage"
import { writeAuditLog } from "@/lib/hunter/audit"
import {
  checkHunterAnalyzeRateLimit,
  rateLimitedResponse,
  reserveHunterAnalysis,
} from "@/lib/upstash-rate-limiter"
import {
  getSanitizedGeminiVisionModel,
  REALTIME_VISION_DEFAULT_MODEL,
} from "@/lib/gemini-util"
import type { HunterHazard } from "@/lib/hunter/types"
import { RETENTION_DAYS } from "@/lib/retention/policy"

export const runtime = "nodejs"
export const maxDuration = 60

/**
 * Gemini で解析したときに検出に紐づける推論モデル名 (hazard_detections.model 用)。
 * callGeminiVision が実際に解決するモデルと同じ手順で解決し、DB記録と実呼び出しを一致させる。
 * Claude で解析したときは analysis.model(Claude のモデル名)を記録する。
 */
const HUNTER_VISION_MODEL = getSanitizedGeminiVisionModel(REALTIME_VISION_DEFAULT_MODEL)
/** AI を 1 回呼ぶごとに、実際のトークン数で使用量のログ(管理画面の費用)へ書く。 */
function logHunterAiUsage(usage: HunterAiUsage): void {
  const model = usage.provider === "anthropic" && usage.model ? usage.model : HUNTER_VISION_MODEL
  logApiUsage({
    api_provider: usage.provider,
    api_endpoint: "hunter-analyze",
    model_name: model,
    input_tokens: usage.inputTokens,
    output_tokens: usage.outputTokens,
    request_count: 1,
    estimated_cost_usd: calculateCost({
      provider: usage.provider,
      model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
    }),
    success: usage.ok,
    ...(usage.ok ? {} : { error_message: usage.provider === "anthropic" ? "unusable answer; fell back to Gemini" : "request failed" }),
  })
}

/** きょうの分が終わったときに、子どもの画面へそのまま出す文(待っても きょうは使えないので「あした」と言う)。 */
const DAILY_LIMIT_MESSAGE = "しゃしんを しらべるのは、きょうは ここまで。つづきは また あした！"
/** 共用のデモでは、まだ 1 枚も調べていない人にも出る。みんなで使っていることを伝える。 */
const DEMO_DAILY_LIMIT_MESSAGE = "デモは みんなで つかっているよ。しゃしんを しらべるのは、きょうは ここまで。また あした ためしてね！"

/** 写真の保持期限。サーバ側で now() から算出する。日数はプライバシーポリシーの表と同じ値(lib/retention/policy.ts) */
const PHOTO_RETENTION_DAYS = RETENTION_DAYS.hunterPhoto

/**
 * save=true のときだけ呼ばれる保存フロー (Phase 1)。
 * - マスク済み画像のみを非公開バケットへ保存 (未マスク画像は保存・ログしない)。
 * - hunter_photos / hazard_detections へ insert、監査ログを記録、署名URLを発行。
 * - 失敗してもゲームは継続できるよう、ここでは throw せず結果を返す。
 */
async function savePhoto(
  actor: Extract<Awaited<ReturnType<typeof getActor>>, { kind: "user" }>,
  imageBase64: string,
  pin: { latitude: number; longitude: number },
  hazards: readonly HunterHazard[],
  /** 解析に使ったモデル(Claude で解析したときの名前。無ければ Gemini の既定)。 */
  model: string = HUNTER_VISION_MODEL,
): Promise<{ photoId: string | null; signedUrl: string | null; savedError: boolean }> {
  try {
    const photoId = crypto.randomUUID()
    const { path } = await uploadMaskedPhoto(actor.id, photoId, imageBase64)

    const retentionUntil = new Date(
      Date.now() + PHOTO_RETENTION_DAYS * 24 * 60 * 60 * 1000,
    ).toISOString()

    try {
      await saveHunterPhoto(actor, {
        id: photoId, imageKey: path, pinLat: pin.latitude, pinLng: pin.longitude,
        retentionUntil,
        detections: hazards.map((hazard) => ({
        type: hazard.type,
        kind: hazard.kind ?? null,
        accidentLink: hazard.accidentLink ?? null,
        // region 列は JSON。当たり枠と focus を同居させ、きろくの再プレイでも同じ判定にする(移行不要)。
        region: {
          ...hazard.region,
          ...(hazard.hitRegion ? { hitRegion: { ...hazard.hitRegion } } : {}),
          ...(hazard.focusPoint ? { focusPoint: { ...hazard.focusPoint } } : {}),
        },
        severity: hazard.severity,
        kidExplanation: hazard.kidExplanation,
        safeAction: hazard.safeAction,
        confidence: hazard.confidence,
        model,
        })),
      })
    } catch (error) {
      await deletePhotoObjects(actor.id, photoId).catch(() => undefined)
      throw error
    }

    await writeAuditLog(actor, "analyze_save", photoId)

    const signedUrl = createPhotoSignedUrl(path)
    return { photoId, signedUrl, savedError: false }
  } catch (error) {
    console.error("hunter/analyze save failed:", error)
    return { photoId: null, signedUrl: null, savedError: true }
  }
}

/**
 * POST /api/hunter/analyze — きけんハンター 探索モードの画像解析 (Phase 0)
 *
 * - 認証必須
 * - レート制限 (高コストAIエンドポイント, B6)
 * - 第三者AI送信の同意ゲート (consent, B3)
 * - 画像は保存しない (Phase 0)。マスク済み画像のみが送られてくる前提。
 * - ピン周辺の事故統計を AI プロンプトに注入し、「気をつけるカード」用サマリを返す。
 */
export async function POST(request: NextRequest) {
  const actor = await getActor()
  if (actor.kind !== "user") {
    return NextResponse.json({ error: "認証が必要です" }, { status: 401 })
  }

  const rate = await checkHunterAnalyzeRateLimit(actor.id)
  if (!rate.success) {
    return rateLimitedResponse(rate.reset)
  }

  const body = await readBoundedJsonObject(request, MAX_HAZARD_ANALYSIS_BODY_BYTES)
  if (body.ok === false) {
    const error = body.status === 413 ? "写真が大きすぎます" : "リクエストJSONが正しくありません"
    return NextResponse.json({ error }, { status: body.status })
  }

  const parsed = parseAnalyzeBody(body.data)
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }

  const { imageBase64, pin, save } = parsed.data

  const demo = isDemoAccountEmail(actor.email)
  const quota = await reserveHunterAnalysis(actor.id, AI_CALLS_PER_ANALYSIS, { demo })
  if (!quota.success) {
    const dailyMessage = demo ? DEMO_DAILY_LIMIT_MESSAGE : DAILY_LIMIT_MESSAGE
    return rateLimitedResponse(quota.reset, quota.daily ? dailyMessage : undefined)
  }

  // 事故統計は失敗してもゲームを止めない (graceful degrade)。
  const accidentStats = await fetchNearbyAccidentStats(pin)
  const accidentSummary = buildAccidentSummary(accidentStats)

  const sessionId =
    globalThis.crypto?.randomUUID?.() ?? `hunter-${Date.now()}`

  try {
    // 専用ハンターAIは throw しない (失敗/空/解析不能はガイドモードで吸収)。
    const analysis = await analyzeHunterImage(imageBase64, {
      sessionId,
      accidentSummary,
      purpose: "hunter-explore",
      onUsage: logHunterAiUsage,
      cropper: imagesCropperFor(actor.id),
    })

    // フォールバック理由は HTTP では検知できないため必ず構造化ログへ。
    if (analysis.usedFallback && analysis.fallbackReason) {
      logAnalyzeFallback(analysis.fallbackReason, sessionId)
    }
    if (analysis.reviewed === false) logReviewMissing(sessionId)
    if (analysis.missedSurveys?.length) logSurveyMissing(analysis.missedSurveys, sessionId)

    // トラスト境界の格上げ(任意): 正解鍵のみを匿名・短TTLで保存し、session 再採点を
    // サーバ権威にする。Upstash 未設定なら no-op(=従来のクライアント供給で採点)。
    // 画像/PII は保存しない。
    await putAnswerKey(sessionId, {
      hazards: analysis.hazards.map(toCachedHazardKey),
      quiz: analysis.quiz.map((q) => ({
        id: q.id,
        kind: q.kind,
        correctChoiceId: q.correctChoiceId,
        answerRegion: q.answerRegion,
      })),
      rules: HUNTER_RULES_VERSION,
    })

    // 保存はオプトイン (save=true) かつ explore で hazards があるときのみ。
    const saved =
      save && analysis.mode === "explore" && analysis.hazards.length > 0
        ? await savePhoto(actor, imageBase64, pin, analysis.hazards, analysis.model)
        : null

    return NextResponse.json({
      sessionId,
      rules: HUNTER_RULES_VERSION,
      mode: analysis.mode,
      hazards: analysis.hazards,
      quiz: analysis.quiz,
      safePoints: analysis.safePoints,
      // おうちの人むけの根拠(こたえあわせで使う)。保存はしない。
      parentNotes: analysis.parentNotes ?? [],
      // 道のようす(おうちの人むけ)。保存はしない。
      scene: analysis.scene ?? null,
      accident: accidentSummary,
      usedFallback: analysis.usedFallback,
      fallbackReason: analysis.fallbackReason,
      noHazardFollow: analysis.noHazardFollow,
      analysisTimestamp: new Date().toISOString(),
      ...(saved
        ? {
            photoId: saved.photoId,
            signedUrl: saved.signedUrl,
            savedError: saved.savedError,
          }
        : {}),
      // 「のこす」を選んだのに保存しなかった理由(guide=危険が見つからなかった)。
      // 黙って空のノートにせず、クライアントが子どもに理由を伝えるための印。
      ...(save && !saved ? { saveSkipped: analysis.mode === "guide" ? "guide" : "no-hazards" } : {}),
    })
  } catch (error) {
    // belt: 想定外の例外でも 502 を出さず、ガイドモード 200 で体験を止めない。
    console.error("hunter/analyze unexpected error:", error)
    logAnalyzeFallback("ai_error", sessionId)
    const guide = buildGuideMode(accidentSummary, "ai_error", [], sessionId)

    // 通常経路と同じく正解鍵をキャッシュする(省略すると、Upstash 設定済み環境で
    // /api/hunter/session の 409 トラスト境界チェックがこのセッションを常に
    // 「キャッシュミス=改ざんの疑い」として弾いてしまい、正しく回答しても
    // 採点0点になる)。
    await putAnswerKey(sessionId, {
      hazards: [],
      quiz: guide.quiz.map((q) => ({
        id: q.id,
        kind: q.kind,
        correctChoiceId: q.correctChoiceId,
        answerRegion: q.answerRegion,
      })),
    })

    return NextResponse.json({
      sessionId,
      mode: guide.mode,
      hazards: guide.hazards,
      quiz: guide.quiz,
      safePoints: guide.safePoints,
      accident: accidentSummary,
      usedFallback: true,
      fallbackReason: guide.fallbackReason,
      noHazardFollow: guide.noHazardFollow,
      analysisTimestamp: new Date().toISOString(),
    })
  }
}
