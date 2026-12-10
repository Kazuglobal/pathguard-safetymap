import { NextRequest, NextResponse } from "next/server"

import { analyzeImagePipeline } from "@/lib/gemini-hazard"
import { getActor } from "@/lib/auth/actor"
import { MAX_HAZARD_ANALYSIS_BODY_BYTES, parseHazardImage, parseHazardMarkers } from "@/lib/hazard-game-request"
import { readBoundedJsonObject } from "@/lib/read-bounded-json"
import { logServerError } from "@/lib/server-error-log"
import { checkHazardAnalysisUploadRateLimit, checkPaidApiRateLimit, rateLimitedResponse } from "@/lib/upstash-rate-limiter"
import { calculateSafetyQuestPoints } from "@/lib/safety-quest"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  const actor = await getActor()
  if (actor.kind !== "user") {
    return NextResponse.json({ error: "認証が必要です" }, { status: 401 })
  }

  const uploadRate = await checkHazardAnalysisUploadRateLimit(actor.id)
  if (!uploadRate.success) return rateLimitedResponse(uploadRate.reset)

  const body = await readBoundedJsonObject(request, MAX_HAZARD_ANALYSIS_BODY_BYTES)
  if (body.ok === false) {
    const error = body.status === 413 ? "リクエストが大きすぎます" : "リクエストJSONが正しくありません"
    return NextResponse.json({ error }, { status: body.status })
  }

  const imageBase64 = parseHazardImage(body.data.imageBase64)
  const userMarkers = parseHazardMarkers(body.data.userMarkers ?? [])

  if (!imageBase64 || !userMarkers) {
    return NextResponse.json({ error: "画像データまたはマーカーが正しくありません" }, { status: 400 })
  }

  const rate = await checkPaidApiRateLimit('ai', actor.id)
  if (!rate.success) return rateLimitedResponse(rate.reset)
  let analysis: Awaited<ReturnType<typeof analyzeImagePipeline>>
  try {
    analysis = await analyzeImagePipeline(imageBase64, userMarkers, "child")
  } catch (error) {
    logServerError("safety-quest/private-practice.pipeline", error)
    return NextResponse.json({ error: "画像の分析中にエラーが発生しました。" }, { status: 422 })
  }
  const pointsAwarded = calculateSafetyQuestPoints({
    rawPoints: analysis.score.score,
    sourceType: "private",
  })

  return NextResponse.json({
    private: true,
    pointsAwarded,
    score: analysis.score,
    vision: analysis.vision,
    think: analysis.think,
    educationalTips: [
      "この練習写真は公開チャレンジには追加されません。",
      ...analysis.educationalTips,
    ],
    analysisTimestamp: analysis.analysisTimestamp,
  })
}
