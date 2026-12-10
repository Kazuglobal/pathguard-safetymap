import { NextRequest, NextResponse } from "next/server"

export const runtime = "nodejs"
import { createServerClient } from "@/lib/supabase-server"
import { analyzeImagePipeline } from "@/lib/gemini-hazard"
import {
  getSanitizedGeminiVisionModel,
  REALTIME_VISION_DEFAULT_MODEL,
} from "@/lib/gemini-util"
import type { PipelineAnalysisResultWithComparison } from "@/lib/hazard-game-types"
import { logApiUsage } from "@/lib/api-usage-logger"
import { calculateCost } from "@/lib/api-cost-calculator"
import { hazardPromptTypeSchema, MAX_HAZARD_ANALYSIS_BODY_BYTES, parseHazardImage, parseHazardMarkers } from "@/lib/hazard-game-request"
import { readBoundedJsonObject } from "@/lib/read-bounded-json"
import { logServerError } from "@/lib/server-error-log"
import { checkHazardAnalysisUploadRateLimit, checkPaidApiRateLimit, rateLimitedResponse } from "@/lib/upstash-rate-limiter"

/** analyzeImagePipeline が実際に使うモデルと同じ手順で解決したモデル名(使用量ログ用)。 */
const HAZARD_VISION_MODEL = getSanitizedGeminiVisionModel(REALTIME_VISION_DEFAULT_MODEL)
/** 1解析 = 1 Vision呼び出しのトークン概算(画像+プロンプト / JSON応答)。 */
const ESTIMATED_ANALYZE_INPUT_TOKENS = 2500
const ESTIMATED_ANALYZE_OUTPUT_TOKENS = 1000
/** 単価表(api-cost-calculator)から解決モデルで算出し、GEMINI_VISION_MODEL 上書き時もモデル名とコストが整合する。 */
const ESTIMATED_ANALYZE_COST_USD = calculateCost({
  provider: "gemini",
  model: HAZARD_VISION_MODEL,
  inputTokens: ESTIMATED_ANALYZE_INPUT_TOKENS,
  outputTokens: ESTIMATED_ANALYZE_OUTPUT_TOKENS,
})

function toLegacyOverallSafety(score: number): number {
  if (score >= 80) return 5
  if (score >= 60) return 4
  if (score >= 40) return 3
  if (score >= 20) return 2
  return 1
}

function toLegacyHazards(result: PipelineAnalysisResultWithComparison) {
  return result.vision.hazards.map((item) => ({
    type: item.label,
    description: item.description,
    severity: item.confidence >= 0.8 ? 5 : item.confidence >= 0.5 ? 4 : 3,
    location: item.category,
    confidence: item.confidence,
    bbox: item.positions[0]
      ? {
          x: item.positions[0].x,
          y: item.positions[0].y,
          width: item.positions[0].width,
          height: item.positions[0].height,
        }
      : undefined,
  }))
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerClient()

    // Check if user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json(
        { error: "認証が必要です" },
        { status: 401 }
      )
    }

    const uploadRate = await checkHazardAnalysisUploadRateLimit(user.id)
    if (!uploadRate.success) return rateLimitedResponse(uploadRate.reset)

    const body = await readBoundedJsonObject(request, MAX_HAZARD_ANALYSIS_BODY_BYTES)
    if (body.ok === false) {
      const error = body.status === 413
        ? `リクエストサイズが大きすぎます。最大${MAX_HAZARD_ANALYSIS_BODY_BYTES / 1024 / 1024}MBまでです`
        : "リクエストデータの形式が正しくありません"
      return NextResponse.json({ error }, { status: body.status })
    }

    const imageBase64 = parseHazardImage(body.data.imageBase64)

    if (!imageBase64) {
      return NextResponse.json(
        { error: "JPEG、PNG、WebP または GIF の画像を指定してください" },
        { status: 400 }
      )
    }

    const userMarkers = parseHazardMarkers(body.data.userMarkers ?? [])
    const promptType = hazardPromptTypeSchema.safeParse(body.data.promptType)
    if (!userMarkers || !promptType.success) {
      return NextResponse.json({ error: "マーカーまたは解析の種類が正しくありません" }, { status: 400 })
    }
    const rate = await checkPaidApiRateLimit('ai', user.id)
    if (!rate.success) return rateLimitedResponse(rate.reset)

    let pipelineResult: PipelineAnalysisResultWithComparison
    /** Claude が使える答えを返したか(このあとの失敗を Gemini の失敗として記録しないため)。 */
    let claudeAnswered = false

    try {
      // visionModelDefault / preferClaude はこのルート(ハザードゲーム)だけが渡す。
      // 共有パイプラインの他の呼び出し元(safety-quest等)を移行させないための明示指定。
      // 解析は Claude(Haiku 5.5)を先に使い、使えない・失敗したときは Gemini。
      pipelineResult = await analyzeImagePipeline(imageBase64, {
        userMarkers,
        promptType: promptType.data,
        visionModelDefault: REALTIME_VISION_DEFAULT_MODEL,
        preferClaude: true,
        // Claude は応答が届いたら(使えずに Gemini へ切り替えたときも)実際のトークン数で記録する
        onClaudeUsage: (attempt) => {
          claudeAnswered = claudeAnswered || attempt.ok
          logApiUsage({
            api_provider: 'anthropic',
            api_endpoint: 'hazard-analyze',
            model_name: attempt.model,
            input_tokens: attempt.inputTokens,
            output_tokens: attempt.outputTokens,
            request_count: 1,
            estimated_cost_usd: calculateCost({
              provider: 'anthropic',
              model: attempt.model,
              inputTokens: attempt.inputTokens,
              outputTokens: attempt.outputTokens,
            }),
            success: attempt.ok,
            ...(attempt.ok ? {} : { error_message: 'unusable answer; fell back to Gemini' }),
          })
        },
      })

      const { score, vision } = pipelineResult
      const totalDetections =
        vision.safetyEquipment.length +
        vision.hazards.length +
        vision.traffic.length +
        vision.obstructions.length

      console.log(
        `Pipeline complete: score=${score.score} (${score.level}), ` +
        `detections=${totalDetections}, ` +
        `contextual_risks=${pipelineResult.think.contextualRisks.length}, ` +
        `inference=${vision.inferenceTimeMs}ms`
      )

    } catch (analysisError) {
      logServerError("hazard-game/analyze.pipeline", analysisError)
      const message = analysisError instanceof Error ? analysisError.message : ""
      let error = "画像の分析中にエラーが発生しました。"
      let status = 422
      if (/\b40[13]\b|unauthorized|forbidden|api\s*key|認証|APIキー/i.test(message)) {
        error = "画像分析サービスの認証に失敗しました。管理者にお問い合わせください。"
        status = 401
      } else if (/\b429\b|quota|rate limit|利用枠|クレジット/i.test(message)) {
        error = "画像分析サービスの利用枠を超えました。しばらくしてから、もう一度お試しください。"
        status = 429
      } else if (/サイズ|大きすぎ/.test(message)) {
        status = 413
      }

      // Claude が答えたあとに失敗したときは Gemini を呼んでいないので、Gemini の失敗としては数えない
      if (!claudeAnswered) {
        logApiUsage({ api_provider: 'gemini', api_endpoint: 'hazard-analyze', model_name: HAZARD_VISION_MODEL, request_count: 1, estimated_cost_usd: 0, success: false, error_message: error })
      }
      return NextResponse.json({ error }, { status })
    }

    // AI-derived safety scores are display-only, never persistent currency.

    // Claude で解析したときは onClaudeUsage で記録済み。Gemini で解析したときだけ、ここで記録する
    if (pipelineResult.analysisModel?.provider !== 'anthropic') {
      logApiUsage({
        api_provider: 'gemini',
        api_endpoint: 'hazard-analyze',
        model_name: HAZARD_VISION_MODEL,
        request_count: 1,
        estimated_cost_usd: ESTIMATED_ANALYZE_COST_USD,
        success: true,
      })
    }

    // Return both new pipeline format and legacy-compatible fields
    return NextResponse.json({
      success: true,
      // New pipeline fields
      vision: pipelineResult.vision,
      think: pipelineResult.think,
      score: pipelineResult.score,
      educationalTips: pipelineResult.educationalTips,
      analysisTimestamp: pipelineResult.analysisTimestamp,
      comparison: pipelineResult.comparison,
      // Legacy-compatible fields
      hazards: toLegacyHazards(pipelineResult),
      overallSafety: toLegacyOverallSafety(pipelineResult.score.score),
      legacyScore: pipelineResult.score.score,
      sessionId: null,
    })

  } catch (error) {
    logServerError("hazard-game/analyze.POST", error)
    return NextResponse.json(
      { error: "画像の分析中にエラーが発生しました。もう一度お試しください。" },
      { status: 500 }
    )
  }
}

export async function GET() {
  try {
    const supabase = await createServerClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json(
        { error: "認証が必要です" },
        { status: 401 }
      )
    }

    return NextResponse.json({
      sessions: [],
      stats: {
        totalSessions: 0,
        averageScore: 0,
        highScore: 0,
        totalHazardsDetected: 0,
      },
    })

  } catch (error) {
    logServerError("hazard-game/analyze.GET", error)
    return NextResponse.json(
      { error: "ゲーム履歴の取得に失敗しました" },
      { status: 500 }
    )
  }
}
