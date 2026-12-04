import { NextRequest, NextResponse } from "next/server"

import { getActor } from "@/lib/auth/actor"
import { getServiceActor } from "@/lib/auth/service-actor"
import { recordSafetyQuestAttemptAndAward } from "@/lib/db/repos/gamification.repo"
import { parseHazardMarkers } from "@/lib/hazard-game-request"
import type { UserMarker } from "@/lib/hazard-game-types"
import { readBoundedJsonObject } from "@/lib/read-bounded-json"
import {
  findSampleSafetyQuestChallenge,
  scoreSafetyQuestAttempt,
  type SafetyQuestAttemptMode,
  type SafetyQuestQuizAnswer,
} from "@/lib/safety-quest"
import { checkApiRateLimit, rateLimitedResponse } from "@/lib/upstash-rate-limiter"

export const runtime = "nodejs"

const VALID_MODES = new Set<SafetyQuestAttemptMode>(["hazard", "quiz-battle"])
const MAX_ATTEMPT_BODY_BYTES = 64 * 1024

function readQuizAnswer(payload: unknown): SafetyQuestQuizAnswer | null {
  if (!payload || typeof payload !== "object" || !("answer" in payload)) return null
  const { answer } = payload
  return answer === "danger" || answer === "watch" || answer === "rush" ? answer : null
}

async function persistAttempt({
  actor,
  challengeId,
  mode,
  userMarkers,
  answerPayload,
  result,
  durationMs,
}: {
  actor: Extract<Awaited<ReturnType<typeof getActor>>, { kind: "user" }>
  challengeId: string
  mode: SafetyQuestAttemptMode
  userMarkers: UserMarker[]
  answerPayload: { answer: SafetyQuestQuizAnswer; correct: boolean } | null
  result: ReturnType<typeof scoreSafetyQuestAttempt>
  durationMs: number | null
}) {
  return recordSafetyQuestAttemptAndAward(actor, getServiceActor(), {
    challengeId,
    mode,
    userMarkers,
    answerPayload,
    score: result.score,
    accuracy: result.accuracy,
    durationMs,
    pointsAwarded: result.pointsAwarded,
  })
}

export async function POST(request: NextRequest) {
  const actor = await getActor()
  if (actor.kind !== "user") {
    return NextResponse.json({ error: "認証が必要です" }, { status: 401 })
  }
  const rate = await checkApiRateLimit(`safety-quest-attempt:${actor.id}`)
  if (!rate.success) return rateLimitedResponse(rate.reset)

  const body = await readBoundedJsonObject(request, MAX_ATTEMPT_BODY_BYTES)
  if (body.ok === false) {
    const error = body.status === 413 ? "リクエストが大きすぎます" : "リクエストJSONが正しくありません"
    return NextResponse.json({ error }, { status: body.status })
  }

  const submitted = body.data
  const challengeId = typeof submitted.challengeId === "string" ? submitted.challengeId : ""
  const mode = typeof submitted.mode === "string" && VALID_MODES.has(submitted.mode as SafetyQuestAttemptMode)
    ? submitted.mode as SafetyQuestAttemptMode
    : null
  const userMarkers = parseHazardMarkers(submitted.userMarkers)

  if (!challengeId || !mode || !userMarkers) {
    return NextResponse.json({ error: "チャレンジID、モード、マーカーが必要です" }, { status: 400 })
  }

  // 問題はアプリで用意した見本だけ(報告の写真は使い回さない。UIUX改装 項目57)
  const challenge = findSampleSafetyQuestChallenge(challengeId)
  if (!challenge) {
    return NextResponse.json({ error: "チャレンジが見つかりません" }, { status: 404 })
  }

  const durationMs = typeof submitted.durationMs === "number" && Number.isSafeInteger(submitted.durationMs)
    && submitted.durationMs >= 0 ? submitted.durationMs : null
  const quizAnswer = mode === "quiz-battle" ? readQuizAnswer(submitted.answerPayload) : null
  const result = scoreSafetyQuestAttempt({
    challenge,
    mode,
    userMarkers,
    quizAnswer,
    durationMs,
  })
  const answerPayload = quizAnswer === null ? null : { answer: quizAnswer, correct: result.quizCorrect }

  let awardedPoints: number
  try {
    const saved = await persistAttempt({ actor, challengeId, mode, userMarkers, answerPayload, result, durationMs })
    awardedPoints = saved.pointsAwarded
  } catch (error) {
    console.error("Safety Quest attempt persistence failed", error instanceof Error ? error.message : "unknown")
    return NextResponse.json({ error: "結果の保存に失敗しました" }, { status: 500 })
  }

  const persistedResult = awardedPoints === result.pointsAwarded
    ? result
    : { ...result, pointsAwarded: awardedPoints, rewardKeys: [] }

  return NextResponse.json({
    result: persistedResult,
    next: {
      rewardsUnlocked: persistedResult.rewardKeys,
      dailyMissionDelta: {
        hazardFinds: result.matches,
        quizCorrect: result.quizCorrect ? 1 : 0,
        clearedStages: result.score >= 60 ? 1 : 0,
      },
    },
  })
}
