// =============================================
// きけんハンター クイズモード ロジック
// 写真で見つかった危険(場所と種類)と、種類ごとの確かめた問題(quiz-bank.ts)から、
// 写真連動のクイズ(HunterQuizItem)を作り、サーバ再採点と整合させる。
// =============================================

import { kidAccidentLabel } from "./accident-context"
import { buildRotatedChoices } from "./quiz-choices"
import { SPATIAL_TAP_MARGIN, tapWithinRegion } from "./spatial-hit"
import type { KidQuiz } from "@/lib/hunter/quiz-bank"
import type {
  HunterAccidentSummary,
  HunterHazard,
  HunterQuizAnswer,
  HunterQuizItem,
  HunterQuizOutcome,
  HunterQuizResult,
  HunterRegion,
} from "./types"

const QUIZ_POINTS = 100
/** place 問題の当たり判定マージン(全写真タップモード共通の指先補正)。 */
export const PLACE_NEAR_MARGIN = SPATIAL_TAP_MARGIN
/** 1セッションの最大出題数(低学年の集中時間に配慮)。 */
export const MAX_QUIZ = 3
/** place(写真タップ)へ昇格する最低 confidence。 */
const PLACE_CONF_MIN = 0.82
/** place へ昇格する region 面積の範囲(小さすぎ/大きすぎは choice 据置)。 */
const PLACE_AREA_MIN = 0.02
const PLACE_AREA_MAX = 0.12

/** 事故データに基づく「リアリティの一言」(断定しない・件数と種類のみ)。 */
function realityLine(accident: HunterAccidentSummary): string {
  if (!accident.hasData) return ""
  if (accident.childInvolved > 0) {
    return `じつは このあたりでは 子どもが かかわる 事故が ${accident.childInvolved}件 あったよ。`
  }
  if (!accident.topAccidentType) {
    return `じつは このあたりでは 事故が ${accident.totalAccidents}件 あったよ。`
  }
  return `じつは このあたりでは 「${kidAccidentLabel(accident.topAccidentType)}」が ${accident.totalAccidents}件 あったよ。`
}

function withReality(base: string, reality: string): string {
  return reality ? `${base} ${reality}` : base
}

function regionArea(region: HunterRegion): number {
  return region.w * region.h
}

function isPlaceEligible(hazard: HunterHazard): boolean {
  if (hazard.confidence < PLACE_CONF_MIN) return false
  const area = regionArea(hazard.region)
  return area >= PLACE_AREA_MIN && area <= PLACE_AREA_MAX
}

function themeFor(hazard: HunterHazard): string | null {
  // hazard.accidentLink は sanitizeDangerPoints で既に kidAccidentLabel を通過済み
  // (子ども向け語彙が保証済み)なので、ここで再度かけない(二重適用による劣化防止)。
  // AI が「写真の状況と対応しない」と判断して null にした点へ、地域統計の事故タイプを
  // テーマ札として被せない(写真と無関係な事故類型の誤学習を防ぐ)。
  return hazard.accidentLink ?? null
}

/**
 * 見つかった危険(hazards)と、その種類の問題(quizzes)から写真連動のクイズを生成する。
 * quizzes[i] は hazards[i] に対応する。
 * - 高信頼&適度な大きさの点だけ place(写真タップ)へ昇格(誤審を抑止)。
 *   同じ名前の危険がほかにもある写真では聞かない(正しいほうを押しても、もう片方だと不正解になる)。
 * - それ以外は同じ点の choice(4択)へ。
 * - 変化をつけるため place は最大 ceil(max/2) 件。同じ問題文は 2 回出さない(同じ種類が 3 つある写真)。
 */
export function buildPhotoQuiz(
  hazards: readonly HunterHazard[],
  quizzes: readonly KidQuiz[],
  accident?: HunterAccidentSummary,
  max: number = MAX_QUIZ,
): HunterQuizItem[] {
  const limit = Math.max(1, max)
  const placeBudget = Math.ceil(limit / 2)
  const items: HunterQuizItem[] = []
  let placeCount = 0

  const count = Math.min(hazards.length, quizzes.length)
  for (let i = 0; i < count && items.length < limit; i += 1) {
    const hazard = hazards[i]
    const quiz = quizzes[i]
    const theme = themeFor(hazard)
    // 事故の一言は 1 問目にだけ添える(3 問連続で同じ文が並ぶと解説の情報量が下がる)。
    const reality = items.length === 0 && accident ? realityLine(accident) : ""

    const isOnlyOne = hazards.filter((h) => h.type === hazard.type).length === 1
    if (isOnlyOne && isPlaceEligible(hazard) && placeCount < placeBudget) {
      placeCount += 1
      items.push({
        id: `q-place-${i}`,
        kind: "place",
        theme,
        question: `「${hazard.type}」は どこかな？しゃしんを タップして さがそう！`,
        answerHazardId: hazard.id,
        answerRegion: hazard.region,
        explanation: withReality(hazard.kidExplanation, reality),
        accidentLink: hazard.accidentLink ?? null,
      })
      continue
    }

    if (items.some((item) => item.question === quiz.question)) continue

    // seed は hazard.id(= `${sessionId}-${i}` を含む)を使い、正解の表示位置が
    // 写真・セッションをまたいで固定化されない(記憶で解けない)ようにする。
    const { choices, correctChoiceId } = buildRotatedChoices(quiz.choices, hazard.id)
    items.push({
      id: `q-choice-${i}`,
      kind: "choice",
      theme,
      question: quiz.question,
      choices,
      correctChoiceId,
      explanation: withReality(quiz.explanation, reality),
      accidentLink: hazard.accidentLink ?? null,
    })
  }

  return items
}

// ---- 採点 ----

export function judgeQuizAnswer(
  item: HunterQuizItem,
  answer: HunterQuizAnswer | undefined,
): HunterQuizOutcome {
  let correct = false
  if (answer) {
    if (item.kind === "place" && answer.tap && item.answerRegion) {
      correct = tapWithinRegion(answer.tap, item.answerRegion, PLACE_NEAR_MARGIN)
    } else if (item.kind === "choice" && answer.choiceId) {
      correct = answer.choiceId === item.correctChoiceId
    }
  }
  return { itemId: item.id, correct, points: correct ? QUIZ_POINTS : 0 }
}

export function scoreQuiz(
  items: readonly HunterQuizItem[],
  answers: readonly HunterQuizAnswer[],
): HunterQuizResult {
  const byId = new Map(answers.map((a) => [a.itemId, a]))
  const outcomes = items.map((item) => judgeQuizAnswer(item, byId.get(item.id)))
  const correct = outcomes.filter((o) => o.correct).length
  const score = outcomes.reduce((sum, o) => sum + o.points, 0)
  return { score, correct, total: items.length, outcomes }
}
