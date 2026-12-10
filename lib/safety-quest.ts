import { compareUserMarkersWithAI } from "@/lib/hazard-game-matching"
import type { DetectionItem, UserMarker } from "@/lib/hazard-game-types"

export type SafetyQuestSourceType = "report" | "sample" | "private"
export type SafetyQuestDifficulty = "easy" | "normal" | "hard"
export type SafetyQuestAttemptMode = "hazard" | "quiz-battle" | "private-practice"
export type SafetyQuestQuizAnswer = "danger" | "watch" | "rush"

export type SafetyQuestChallenge = {
  id: string
  sourceType: SafetyQuestSourceType
  reportId: string | null
  title: string
  imageUrl: string
  thumbnailUrl: string
  areaLabel: string
  difficulty: SafetyQuestDifficulty
  status: "active" | "locked" | "retired"
  aiDetections: readonly DetectionItem[]
}

export type SafetyQuestAttemptInput = {
  challenge: SafetyQuestChallenge
  mode: SafetyQuestAttemptMode
  userMarkers: readonly UserMarker[]
  quizAnswer?: SafetyQuestQuizAnswer | null
  durationMs?: number | null
}

export type SafetyQuestAttemptResult = {
  score: number
  accuracy: number
  matches: number
  missed: number
  falsePositives: number
  quizCorrect: boolean
  pointsAwarded: number
  rewardKeys: string[]
  educationalFeedback: string[]
}

const PRIVATE_PRACTICE_POINT_CAP = 120
const SAMPLE_QUIZ_ANSWERS = new Map<string, SafetyQuestQuizAnswer>([
  ["sample-crossing-1", "danger"],
])

function detection(
  category: DetectionItem["category"],
  label: string,
  description: string,
  x: number,
  y: number,
  width = 0.16,
  height = 0.16,
): DetectionItem {
  return {
    category,
    label,
    description,
    count: 1,
    confidence: 0.86,
    coverageRatio: width * height,
    positions: [{ x, y, width, height }],
  }
}

export const SAMPLE_SAFETY_QUEST_CHALLENGES: readonly SafetyQuestChallenge[] = [
  {
    id: "sample-crossing-1",
    sourceType: "sample",
    reportId: null,
    title: "見通しの悪い交差点",
    imageUrl: "/placeholder.jpg",
    thumbnailUrl: "/placeholder.jpg",
    areaLabel: "サンプル通学路",
    difficulty: "normal",
    status: "active",
    aiDetections: [
      detection("hazards", "見通しの悪い角", "角の先から車や自転車が急に出てくる可能性があります。", 0.22, 0.26),
      detection("traffic", "車のかげ", "車のかげで歩行者や自転車が見えにくくなります。", 0.63, 0.35),
      detection("obstructions", "路上の障害物", "歩く場所が狭くなり、車道側へふくらみやすくなります。", 0.48, 0.56),
    ],
  },
]

// 利用者の報告の写真はクエストに使わない(UIUX改装 項目57)。問題は自前の見本(SAMPLE_SAFETY_QUEST_CHALLENGES)だけ

export function calculateSafetyQuestPoints({
  rawPoints,
  sourceType,
}: {
  rawPoints: number
  sourceType: SafetyQuestSourceType
}): number {
  const points = Math.max(0, Math.round(rawPoints))
  return sourceType === "private" ? Math.min(PRIVATE_PRACTICE_POINT_CAP, points) : points
}

function detectionTargetCount(detections: readonly DetectionItem[]): number {
  return detections.reduce((count, item) => count + Math.max(1, item.positions.length), 0)
}

export function scoreSafetyQuestAttempt(input: SafetyQuestAttemptInput): SafetyQuestAttemptResult {
  const comparison = compareUserMarkersWithAI(input.userMarkers, input.challenge.aiDetections)
  const targetCount = detectionTargetCount(input.challenge.aiDetections)
  const matches = comparison.matches.length
  const missed = Math.max(0, targetCount - matches)
  const accuracy = targetCount === 0 ? 0 : Math.round((matches / targetCount) * 100)
  const quizCorrect = input.mode === "quiz-battle"
    && input.challenge.sourceType === "sample"
    && input.quizAnswer != null
    && SAMPLE_QUIZ_ANSWERS.get(input.challenge.id) === input.quizAnswer
  const rawPoints = matches * 50 + Math.floor(accuracy * 0.9) + (quizCorrect ? 80 : 0)
  // Sample rewards require both stages to be complete, with the daily limit enforced by D1.
  const completedSample = quizCorrect && targetCount > 0 && matches === targetCount
  const pointsAwarded = calculateSafetyQuestPoints({
    rawPoints: input.challenge.sourceType === "sample" && !completedSample ? 0 : rawPoints,
    sourceType: input.challenge.sourceType,
  })
  const score = Math.min(100, accuracy + (quizCorrect ? 10 : 0))

  return {
    score,
    accuracy,
    matches,
    missed,
    falsePositives: comparison.unmatchedUserMarkers.length,
    quizCorrect,
    pointsAwarded,
    rewardKeys: pointsAwarded > 0 && accuracy >= 60 ? ["lookout-master"] : [],
    educationalFeedback: [
      matches > 0 ? `${matches}こ見つけられました。` : "まずは赤い丸で危険そうな場所を囲んでみましょう。",
      missed > 0 ? "まだ見つけられる危険があります。車のかげや曲がり角も見てみましょう。" : "すべての危険ポイントを見つけました。",
    ],
  }
}

export function findSampleSafetyQuestChallenge(id: string): SafetyQuestChallenge | null {
  return SAMPLE_SAFETY_QUEST_CHALLENGES.find((challenge) => challenge.id === id) ?? null
}
