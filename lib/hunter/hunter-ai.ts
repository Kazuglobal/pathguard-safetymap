// =============================================
// きけんハンター 専用画像解析
// 汎用 Vision在庫AI(analyzeImagePipeline)を流用せず、専用の依頼で「危険ポイントだけ」を取得する。
//  1 回目「さがす」(survey-prompt.ts): 2 つの担当に同時に頼み、見落とさないように候補を挙げる
//  2 回目「見直す」(review-prompt.ts): 候補を 1 つずつ拡大して確かめ、的外れを落とし、位置と種類を直す
// AI には見ることだけを任せ、子どもに伝える文・行動・クイズは確かめた言葉で組み立てる(sanitize.ts)。
// 探索もクイズも同じ解析の結果で賄う。
// AI は Claude(Haiku 5.5)を先に使い、キーが無い・失敗したときは Gemini に切り替える(vision-request.ts)。
// 見直しができなかったときは、1 回目で確かなものだけを決まった文で出す。
// 失敗・空・解析不能は throw せず、すべてガイドモードへ吸収する。
// 途中で失敗したのに「危険は見つからなかった」と伝えない(調べられなかったことを、そのまま伝える)。
// =============================================

import { buildReviewResponseSchema, buildSurveyResponseSchema } from "@/lib/hunter/ai-request-schema"
import {
  validateHunterResponse,
  validateReviewResponse,
  type RawDangerPoint,
  type RawReviewPoint,
  type RawSafePoint,
  type ValidatedHunterResponse,
  type ValidateHunterOptions,
} from "@/lib/hunter/ai-schema"
import { createDeadline } from "@/lib/hunter/deadline"
import { buildGuideMode } from "@/lib/hunter/fallback-hazards"
import { CLAUDE_REVIEW_SETTINGS, CLAUDE_SURVEY_SETTINGS } from "@/lib/hunter/hunter-claude"
import type { PhotoCrop, PhotoCropper } from "@/lib/hunter/photo-crop"
import { buildPhotoQuiz } from "@/lib/hunter/quiz"
import { mergeReview, toCropPoint } from "@/lib/hunter/review-merge"
import { buildReviewPrompt, type ReviewCandidate } from "@/lib/hunter/review-prompt"
import {
  MAX_ON_SITE_LENGTH,
  safeEvidence,
  safeParentText,
  sanitizeDangerPoints,
  sanitizeSafePoints,
  sanitizeScene,
  selectCandidates,
} from "@/lib/hunter/sanitize"
import { buildSurveyPrompt, MAX_SURVEY_POINTS, SURVEY_THEMES, type SurveyTheme } from "@/lib/hunter/survey-prompt"
import type {
  HunterAccidentSummary,
  HunterAnalyzeResult,
  HunterFallbackReason,
  HunterRegion,
  HunterScene,
} from "@/lib/hunter/types"
import { askVision, safeUsageSink, type HunterAiUsage, type VisionFailure, type VisionOptions } from "@/lib/hunter/vision-request"
import type { LabeledImage } from "@/lib/vision/labeled-image"

export { isRetryableGeminiError, type HunterAiUsage } from "@/lib/hunter/vision-request"

export interface AnalyzeHunterOptions {
  readonly sessionId: string
  /** 事故サマリ。さがす順番のヒント・ガイドモードのテーマ選択・クイズに使用。 */
  readonly accidentSummary: HunterAccidentSummary
  /** ログ/コスト計測の区別用(例 "hunter-explore")。 */
  readonly purpose?: string
  /** 一時的な失敗・読めない JSON のときに 1 回だけやり直すか。既定 true。 */
  readonly allowRetry?: boolean
  /** AI を 1 回呼ぶごとに使用量を渡す(ルートが使用量のログに書く)。 */
  readonly onUsage?: (usage: HunterAiUsage) => void
  /** 写真の一部を切り出す方法(本番は imagesCropperFor)。省略すると、拡大なしで写真全体だけを見直す。 */
  readonly cropper?: PhotoCropper
}

const withoutCrops: PhotoCropper = async (_image, regions) => regions.map(() => null)

/**
 * 見直しを始めるのに最低限ほしい残り時間。これより短ければ 1 回目の結果で出す。
 * 計測では見直しの半分が 16 秒までに終わった。短い残りで始めても、多くは終わらずに待たせるだけになる。
 */
const MIN_REVIEW_MS = 18_000

/** 写っている信号機がこの横断のものか分からないときの根拠。AI の文のままだと「信号機は写っていない」などが残る。 */
const UNCLEAR_SIGNAL_EVIDENCE = "道をわたる所です。写っている信号機が、この横断のものかは、写真だけでは分かりません。"

/** 見直しの結果と、候補ごとに切り出した範囲(見るべき点を写真全体の位置へ直すのに使う)。 */
interface ReviewOutcome {
  readonly points: RawReviewPoint[]
  readonly cropAreas: readonly (HunterRegion | null)[]
  /** Claude が答えたか(Gemini に切り替わったら false)。 */
  readonly byClaude: boolean
}

/** 候補と切り出した画像を、依頼文の「何枚目」と同じ番号で組にする(1 枚目は写真全体)。 */
function pairWithCrops(candidates: readonly RawDangerPoint[], crops: readonly (PhotoCrop | null)[]) {
  const images: LabeledImage[] = []
  const reviewCandidates = candidates.map((point, i): ReviewCandidate => {
    const crop = crops[i] ?? null
    const number = images.length + 2
    if (crop) images.push({ label: `${number}枚目: 候補${i + 1}のまわりを拡大`, dataUrl: crop.dataUrl })
    return {
      kind: point.kind,
      // selectCandidates が必ず focus を入れる
      focus: toCropPoint(point.focus!, crop?.area ?? null),
      evidence: safeEvidence(point.evidence),
      crop: crop ? { number, size: crop.size, photoFocus: point.focus! } : null,
    }
  })
  return { images, reviewCandidates }
}

/** 2 回目。始められない・失敗したときは null(1 回目の結果で続ける)。 */
async function requestReview(
  image: string,
  candidates: readonly RawDangerPoint[],
  scene: HunterScene | null,
  accident: HunterAccidentSummary,
  cropper: PhotoCropper,
  options: VisionOptions,
): Promise<ReviewOutcome | null> {
  if (options.deadline.remaining() < MIN_REVIEW_MS) return null
  const crops = await cropper(image, candidates.map((c) => c.region)).catch((err): null[] => {
    console.warn(`[hunter] photo crop failed (${err instanceof Error ? err.name : "error"})`)
    return candidates.map(() => null)
  })
  const { images, reviewCandidates } = pairWithCrops(candidates, crops)
  const answer = await askVision(
    image,
    {
      prompt: (coords) => buildReviewPrompt({ candidates: reviewCandidates, scene, accident }, coords),
      geminiSchema: buildReviewResponseSchema(),
      parse: (json, parseOptions) =>
        validateReviewResponse(json, { ...parseOptions, cropSizes: candidates.map((_, i) => crops[i]?.size ?? null) }),
      claude: CLAUDE_REVIEW_SETTINGS,
      extraImages: images,
    },
    options,
  )
  if (!answer.value) return null
  return { points: answer.value, cropAreas: candidates.map((_, i) => crops[i]?.area ?? null), byClaude: Boolean(answer.model) }
}

/** 1 回目(2 人の担当の結果を合わせたもの)。 */
interface SurveyOutcome {
  readonly imageUsable: boolean
  readonly dangerPoints: readonly RawDangerPoint[]
  readonly safePoints: readonly RawSafePoint[]
  readonly scene: HunterScene | null
  /**
   * 危険が 1 つも残らなかったときに伝える理由。失敗した担当や「判別できない」と言った担当がいれば、
   * 「見つからなかった」ではなくそちらを伝える(半分しか調べていないため)。
   */
  readonly emptyReason: HunterFallbackReason
  /** 答えが得られなかった担当(両方なら SurveyOutcome にならない)。 */
  readonly missed: readonly SurveyTheme[]
  /** Claude で答えた担当がいれば、そのモデル名。 */
  readonly model?: string
  /** 横断と信号を見る担当(path)に、Claude が答えたか。 */
  readonly pathByClaude: boolean
}

/**
 * 「さがす」の答えを読む。使える写真なのに危険の一覧が無い答え(途中で切れたなど)は、
 * 「調べて 0 件だった」ではなく、読めない答え(null)として扱う。
 */
function parseSurvey(json: unknown, options: ValidateHunterOptions): ValidatedHunterResponse | null {
  const answer = validateHunterResponse(json, options)
  const hasList = Array.isArray((json as { dangerPoints?: unknown } | null)?.dangerPoints)
  return hasList || !answer.imageUsable ? answer : null
}

/**
 * 1 回目。2 つの担当に同時に頼み、結果を合わせる。片方が失敗しても、もう片方で続ける。
 * 両方失敗したときは、理由(ai_error / parse_error)を返す。
 */
async function requestSurvey(
  image: string,
  accident: HunterAccidentSummary,
  options: VisionOptions,
): Promise<SurveyOutcome | VisionFailure> {
  const results = await Promise.all(
    SURVEY_THEMES.map((theme) =>
      askVision<ValidatedHunterResponse>(
        image,
        {
          prompt: (coords) => buildSurveyPrompt(theme, accident, coords),
          geminiSchema: buildSurveyResponseSchema(theme),
          parse: parseSurvey,
          claude: CLAUDE_SURVEY_SETTINGS,
          // 先に見えたことを書かせる作りなので、浅く考えても見つける力は落ちない。
          // 見直しは既定の深さのまま(浅くすると的外れが増える)。どちらも正解つきの写真で計測した。
          geminiThinking: "LOW",
        },
        options,
      ),
    ),
  )
  const [hidden, path] = results
  const answers = results.flatMap((a) => (a.value ? [a.value] : []))
  const failure = hidden.failure ?? path.failure
  if (answers.length === 0) return failure ?? "ai_error"
  return {
    // 片方だけが「判別できない」と言い、もう片方が候補を挙げているときは、使える写真として見直しに回す
    imageUsable: answers.some((a) => a.imageUsable),
    dangerPoints: answers.filter((a) => a.imageUsable).flatMap((a) => a.dangerPoints),
    safePoints: path.value?.safePoints ?? [],
    scene: sanitizeScene(path.value?.scene ?? null),
    emptyReason: failure ?? (answers.some((a) => !a.imageUsable) ? "unusable" : "empty"),
    missed: SURVEY_THEMES.filter((_, i) => !results[i].value),
    model: hidden.model ?? path.model,
    pathByClaude: Boolean(path.model),
  }
}

/**
 * マスク済み画像を専用ハンターAIで解析し、HunterAnalyzeResult を返す。
 * いかなる失敗(ネットワーク/JSON破損/空/解析不能)も throw せず guide で吸収する。
 */
export async function analyzeHunterImage(imageBase64: string, options: AnalyzeHunterOptions): Promise<HunterAnalyzeResult> {
  const { sessionId, accidentSummary, allowRetry = true, cropper = withoutCrops } = options
  const visionOptions: VisionOptions = {
    deadline: createDeadline(),
    onUsage: safeUsageSink(options.onUsage),
    allowRetry,
  }

  // 1) さがす。失敗は ai_error / parse_error のガイド、判別できない写真は unusable。
  const survey = await requestSurvey(imageBase64, accidentSummary, visionOptions)
  if (typeof survey === "string") return buildGuideMode(accidentSummary, survey, [], sessionId)
  if (!survey.imageUsable) return buildGuideMode(accidentSummary, "unusable", [], sessionId)

  const { scene } = survey
  const safePoints = sanitizeSafePoints(survey.safePoints, { sessionId })
  const candidates = selectCandidates(survey.dangerPoints, MAX_SURVEY_POINTS)
  // 安全の工夫は「見つからなかった」ときだけ引き継ぐ(失敗のときは、もう一度ためしてもらう)
  const guide = (reason: HunterFallbackReason) =>
    buildGuideMode(accidentSummary, reason, reason === "empty" ? safePoints : [], sessionId)
  if (candidates.length === 0) return guide(survey.emptyReason)

  // 2) 見直す。1 回目が Gemini だったときは、Claude が使えないので最初から Gemini に頼む。
  const review = await requestReview(imageBase64, candidates, scene, accidentSummary, cropper, {
    ...visionOptions,
    skipClaude: !survey.model,
  })

  // 信号機が写っていて、それがこの横断のものかを Claude が「分からない」と答えたら、「信号が ない」と言い切らず
  // 「曲がってくる車」にする(計測でまちがえた横断は、ほとんどが「分からない」と答えたものだった)。
  // 「この横断に信号は無い」と答えたものは、写真のどこかに信号機があっても、そのまま残す。
  const crossingsByClaude = review ? review.byClaude : survey.pathByClaude
  const signalUnclear = (point: RawDangerPoint) =>
    crossingsByClaude && scene?.signal === true && point.kind === "crossing_no_signal" && point.signalControlsCrossing !== false

  // 3) 仕上げ(文の検証・重複の整理・当たり枠)。
  const merged = mergeReview(candidates, review?.points ?? null, review?.cropAreas)
  const { hazards, quizzes, notes, sources } = sanitizeDangerPoints(
    merged.map((m) => ({
      ...m.point,
      ...(signalUnclear(m.point) ? { kind: "turning_car" as const, evidence: UNCLEAR_SIGNAL_EVIDENCE } : {}),
      // 近くの事故データが無いのに、AI が事故との関係を書くことがある
      accidentLink: accidentSummary.hasData ? m.point.accidentLink : null,
    })),
    { sessionId },
  )
  // 何も残らないとき: 見直しまで終わっていれば 1 回目の理由(ふつうは「見つからなかった」)、終わっていなければ「調べられなかった」
  if (hazards.length === 0) return guide(review ? survey.emptyReason : "ai_error")

  return {
    mode: "explore",
    hazards,
    quiz: buildPhotoQuiz(hazards, quizzes, accidentSummary),
    safePoints,
    noHazardFollow: null,
    usedFallback: false,
    fallbackReason: null,
    parentNotes: notes.map((note, i) => ({ ...note, onSite: safeParentText(merged[sources[i]].onSite, MAX_ON_SITE_LENGTH) })),
    ...(scene ? { scene } : {}),
    reviewed: review !== null,
    ...(survey.missed.length > 0 ? { missedSurveys: survey.missed } : {}),
    ...(survey.model ? { model: survey.model } : {}),
  }
}
