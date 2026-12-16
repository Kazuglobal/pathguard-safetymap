"use client"

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { ReactNode } from "react"
import Image from "next/image"
import dynamic from "next/dynamic"
import { useRouter } from "next/navigation"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import {
  BookOpen,
  CalendarDays,
  Camera,
  Check,
  ChevronRight,
  Eye,
  Home,
  Images,
  Layers,
  Lightbulb,
  Lock,
  Map as MapIcon,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react"

import { mutate } from "swr"

import { pickDailyMission, type HunterDailyMode } from "@/lib/hunter/daily-mission"
import { loadLastPin, saveLastPin } from "@/lib/hunter/last-pin"
import { HUNTER_RULES_VERSION } from "@/lib/hunter/explore-replay"
import { buildStreetScenes } from "@/lib/hunter/street-scenes"
import { buildRevealItems } from "@/lib/hunter/reveal"
import {
  classifySessionFailure,
  postHunterSession,
  type HunterSessionFailure,
  type HunterSessionSummary,
} from "@/lib/hunter/session-client"
import type {
  HunterAccidentSummary,
  HunterAnalysisMode,
  HunterHazard,
  HunterParentNote,
  HunterQuizAnswer,
  HunterQuizItem,
  HunterSafePoint,
} from "@/lib/hunter/types"

import { AnswerRevealScreen } from "./answer-reveal/answer-reveal-screen"
import { CareCard } from "./care-card"
import { ExploreScreen } from "./explore-screen"
import { SafeHuntCanvas } from "./safe-hunt-canvas"
import { useExploreRound } from "./use-explore-round"
import { MaskConfirm } from "./mask-confirm"
import { HunterQuizPanel } from "./quiz-panel"
import { ResultCard } from "./result-card"
import { SessionFailureScreen } from "./session-failure-screen"
import { Onboarding, hasSeenOnboarding, markOnboardingSeen } from "./onboarding"
import {
  BottomBar,
  Celebrate,
  HunterShell,
  Mascot,
  PaperPanel,
  PhotoFrame,
  PrimaryCTA,
  SpeechBubble,
  screenVariants,
  tokens,
  type NavDirection,
} from "./theme"

type Screen =
  | "home"
  | "select"
  | "mask"
  | "pin"
  | "consent"
  | "analyzing"
  | "mode"
  | "explore"
  | "quiz"
  | "safe"
  | "street"
  | "reveal"
  | "result"
  | "records"

type PlayMode = "explore" | "quiz"

/** こたえあわせを どこから開いたか(下のボタンの行き先・ことばが変わる)。 */
type RevealFrom = "play" | "result"

// たんけん画面は explore-screen.tsx へ分けた(テストと既存の import 先を保つため再エクスポート)。
export { ExploreScreen }

interface Pin {
  latitude: number
  longitude: number
}

/** 保存の控えめな通知。skipped=「のこす」を選んだが危険 0 件で保存しなかった。 */
type SaveNotice = "ok" | "error" | "skipped" | null

/** 写真の入口。カメラ直撮り=いま この場所 → ピン画面で現在地を自動提案する。 */
type PhotoSource = "camera" | "album"

/** AI 解析のクライアント側上限。サーバ側(初回35秒+再試行/再出力20秒)より長く取る。 */
const ANALYZE_TIMEOUT_MS = 95_000

const C = tokens.color

// 模擬空間と音源はこのモードを選んだときだけ読み込む。地図・AIを再度呼び出さない。
const StreetExperience = lazy(() => import("./street/street-experience"))

// These screens embed Mapbox and are only reachable after an explicit user
// action. Keeping them client-only avoids shipping Mapbox in the Worker.
const DangerMapScreen = dynamic(
  () => import("./danger-map-screen").then((module) => module.DangerMapScreen),
  { ssr: false },
)
const LocationPinPicker = dynamic(
  () => import("./location-pin-picker").then((module) => module.LocationPinPicker),
  { ssr: false },
)

/** 画面の「深さ」。遷移方向(すすむ/もどる)の判定に使う。 */
const SCREEN_DEPTH: Record<Screen, number> = {
  home: 0,
  records: 1,
  select: 1,
  mask: 2,
  pin: 3,
  consent: 4,
  analyzing: 5,
  mode: 6,
  explore: 7,
  quiz: 7,
  safe: 7,
  street: 7,
  reveal: 8,
  result: 9,
}

export function HunterGame({ userId = null }: { userId?: string | null } = {}) {
  const router = useRouter()
  const [screen, setScreen] = useState<Screen>("home")
  const [direction, setDirection] = useState<NavDirection>(1)
  const [file, setFile] = useState<File | null>(null)
  const [maskedUrl, setMaskedUrl] = useState<string | null>(null)
  const [maskedCount, setMaskedCount] = useState(0)
  const [pin, setPin] = useState<Pin | null>(null)
  const [hazards, setHazards] = useState<readonly HunterHazard[]>([])
  const [accident, setAccident] = useState<HunterAccidentSummary | null>(null)
  const [quiz, setQuiz] = useState<readonly HunterQuizItem[]>([])
  const [safePoints, setSafePoints] = useState<readonly HunterSafePoint[]>([])
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [analysisMode, setAnalysisMode] = useState<HunterAnalysisMode>("explore")
  const [noHazardFollow, setNoHazardFollow] = useState<string | null>(null)
  // おうちの人むけの根拠(こたえあわせで使う)。保存しないので、きろくの再プレイでは空。
  const [parentNotes, setParentNotes] = useState<readonly HunterParentNote[]>([])
  const [revealFrom, setRevealFrom] = useState<RevealFrom>("play")
  const [result, setResult] = useState<HunterSessionSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [celebratePoints, setCelebratePoints] = useState<number | null>(null)
  const [mode, setMode] = useState<PlayMode>("explore")
  // 「のこす(きろく保存)」の同意。第三者AI送信の同意とは別物。既定オフ。
  const [saveConsent, setSaveConsent] = useState(false)
  // 保存結果の控えめな通知(成功/失敗)。ゲームは止めない。
  const [saveNotice, setSaveNotice] = useState<SaveNotice>(null)
  // 「きろくに のこす」で保存できた写真の ID。session に紐づけ、結果画面から きろく へ飛べる。
  const [savedPhotoId, setSavedPhotoId] = useState<string | null>(null)
  // 採点(session)に失敗した理由。0 点の結果を捏造せず、理由と復帰導線を出す。
  const [sessionFailure, setSessionFailure] = useState<HunterSessionFailure | null>(null)
  const [photoSource, setPhotoSource] = useState<PhotoSource>("album")
  // きろくから再プレイ中の写真 ID。期限切れ時は再解析ではなく きろくの再取得で復帰する
  // (maskedUrl は署名URLで data URL ではないため、AI へは送れない)。
  const [replayPhotoId, setReplayPhotoId] = useState<string | null>(null)
  // オンボーディング: null=判定前(SSR) / true=表示 / false=非表示
  const [showOnboarding, setShowOnboarding] = useState<boolean | null>(null)

  const reduce = useReducedMotion()
  // たんけん 1 回ぶん(タップ・理由・虫めがね)。合計はサーバと同じ replayExplore で数える。
  const round = useExploreRound(hazards)
  const resetRound = round.reset
  const foundIds = round.summary.foundIds
  const quizItems = quiz
  const streetScenes = useMemo(
    () => analysisMode === "guide" ? [] : buildStreetScenes(hazards, accident),
    [analysisMode, hazards, accident],
  )

  useEffect(() => {
    setShowOnboarding(!hasSeenOnboarding())
  }, [])

  /** 深さにもとづいて方向を決めてから画面を切りかえる。 */
  const navigate = useCallback(
    (next: Screen) => {
      setDirection(SCREEN_DEPTH[next] >= SCREEN_DEPTH[screen] ? 1 : -1)
      setScreen(next)
    },
    [screen],
  )

  const resetPlay = useCallback(() => {
    resetRound()
    setResult(null)
  }, [resetRound])

  const resetAll = useCallback(() => {
    resetPlay()
    setFile(null)
    setMaskedUrl(null)
    setPin(null)
    setHazards([])
    setAccident(null)
    setQuiz([])
    setSafePoints([])
    setSessionId(null)
    setAnalysisMode("explore")
    setNoHazardFollow(null)
    setParentNotes([])
    setError(null)
    setSavedPhotoId(null)
    setSessionFailure(null)
    setReplayPhotoId(null)
  }, [resetPlay])

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0]
    if (!selected) return
    // 保存の同意は写真ごと。前の1枚の選択を引き継がない。
    setSaveConsent(false)
    setError(null)
    setPhotoSource(event.target.id === "hunter-photo-camera" ? "camera" : "album")
    setFile(selected)
    navigate("mask")
  }

  // 解析の中断用(analyzing 画面の「やめる」)。
  const analyzeAbortRef = useRef<AbortController | null>(null)
  const cancelAnalyze = useCallback(() => {
    analyzeAbortRef.current?.abort()
  }, [])

  const runAnalyze = useCallback(
    async (confirmedPin: Pin, image: string, save: boolean) => {
      if (analyzeAbortRef.current) return
      setBusy(true)
      setError(null)
      setSaveNotice(null)
      setReplayPhotoId(null)
      setDirection(1)
      setScreen("analyzing")
      const controller = new AbortController()
      analyzeAbortRef.current = controller
      // 上流がハングしても無期限に待たせない(「やめて もどる」とは別に時間で打ち切る)。
      let timedOut = false
      const timeout = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, ANALYZE_TIMEOUT_MS)
      try {
        const response = await fetch("/api/hunter/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            imageBase64: image,
            pin: confirmedPin,
            consent: true,
            save,
          }),
        })
        const body = await response.json().catch(() => null)
        // 応答本文を読み込んでいる間に中断した場合も、遅れて来た結果で画面を進めない。
        if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError")
        if (!response.ok || !body) {
          setError(body?.error ?? "写真の解析にしっぱいしました。")
          setDirection(-1)
          setScreen("consent")
          return
        }
        setHazards(body.hazards ?? [])
        setAccident(body.accident ?? null)
        setQuiz(body.quiz ?? [])
        setSafePoints(body.safePoints ?? [])
        setSessionId(body.sessionId ?? null)
        setAnalysisMode(body.mode === "guide" || body.usedFallback || !body.hazards?.length ? "guide" : "explore")
        // 0件は「危険が少ない」根拠にならない。確認できなかったことだけ伝える。
        setNoHazardFollow(body.fallbackReason === "empty" ? null : body.noHazardFollow ?? null)
        setParentNotes(Array.isArray(body.parentNotes) ? body.parentNotes : [])
        const photoId = typeof body.photoId === "string" && !body.savedError ? body.photoId : null
        setSavedPhotoId(photoId)
        if (save) {
          setSaveNotice(body.savedError ? "error" : photoId ? "ok" : body.saveSkipped ? "skipped" : null)
        }
        resetPlay()
        setDirection(1)
        setScreen("mode")
      } catch (err) {
        setDirection(-1)
        setScreen("consent")
        // 自分で「やめる」を押したときはエラー扱いにしない。時間切れは理由を伝える。
        if (timedOut) {
          setError("じかんが かかって、こたえを うけとれなかったよ。すこし まってから もういちど ためしてね。")
        } else if ((err as Error)?.name !== "AbortError") {
          setError("つうしんエラーが おきました。もう一度ためしてね。")
        }
      } finally {
        clearTimeout(timeout)
        analyzeAbortRef.current = null
        setBusy(false)
      }
    },
    [resetPlay],
  )

  // 全発見でも自動で次の画面へ遷移しない: 最後の「どうして あぶない？」と学びのカードを
  // 読む時間を保証するため、遷移は CTA の明示タップに委ねる。
  // (自動 finish だと最終 hit=hazard 1件の写真では学習カードが一度も読めなかった)

  /**
   * サーバ再採点 → こたえあわせ(たんけん)/ 結果画面(クイズ)。
   * 失敗しても 0 点の結果を捏造せず、理由と復帰導線を出す(こたえあわせも飛ばす)。
   * ポイント/ミッションが動いたら SWR のキャッシュを更新する(ポイントはいま画面に出していない。戻すとき用に残す)。
   */
  const finishWith = useCallback(
    async (payload: Record<string, unknown>, fallbackTotal: number, next: "reveal" | "result" = "result") => {
      setBusy(true)
      setSessionFailure(null)
      let ok = false
      try {
        const outcome = await postHunterSession(
          { ...payload, sessionId: sessionId ?? undefined, photoId: savedPhotoId ?? undefined },
          fallbackTotal,
        )
        if (outcome.ok && outcome.result) {
          ok = true
          setResult(outcome.result)
          if (outcome.result.pointsAwarded > 0 || outcome.result.missionsCompleted.length > 0) {
            void mutate("user_points")
            void mutate("missions")
          }
        } else {
          setResult(null)
          setSessionFailure(outcome.failure ?? classifySessionFailure(0, null))
        }
      } finally {
        setBusy(false)
        setDirection(1)
        if (ok && next === "reveal") setRevealFrom("play")
        setScreen(ok ? next : "result")
      }
    },
    [sessionId, savedPhotoId],
  )

  const exploreTaps = round.state.taps
  const finishSession = useCallback(
    () =>
      finishWith(
        { mode: "explore", hazards, taps: exploreTaps, rules: HUNTER_RULES_VERSION },
        hazards.length,
        "reveal",
      ),
    [finishWith, hazards, exploreTaps],
  )

  const finishQuizSession = useCallback(
    (answers: HunterQuizAnswer[]) => finishWith({ mode: "quiz", items: quizItems, answers }, quizItems.length),
    [finishWith, quizItems],
  )

  /**
   * きろくの写真で もういちど さがす(再解析なし・AI コスト 0・待ち 0)。
   * GET /api/hunter/photo/[id] が返す検出結果と新しい sessionId でモード選択へ。
   */
  const startFromRecord = useCallback(
    async (photoId: string): Promise<boolean> => {
      try {
        const response = await fetch(`/api/hunter/photo/${photoId}`)
        const body = await response.json().catch(() => null)
        if (!response.ok || !body || typeof body.signedUrl !== "string") return false
        const loaded: HunterHazard[] = Array.isArray(body.hazards) ? body.hazards : []
        if (loaded.length === 0) return false
        resetAll()
        setMaskedUrl(body.signedUrl)
        setMaskedCount(0)
        setPin(body.pin ?? null)
        setHazards(loaded)
        setSessionId(typeof body.sessionId === "string" ? body.sessionId : null)
        setSavedPhotoId(photoId)
        setReplayPhotoId(photoId)
        setAnalysisMode("explore")
        setDirection(1)
        setScreen("mode")
        return true
      } catch {
        return false
      }
    },
    [resetAll],
  )

  // 発見(hit)時に お祝い演出(ハンドラ挙動は変えず lastOutcome を監視)
  const lastOutcome = round.state.lastOutcome
  useEffect(() => {
    if (lastOutcome?.result !== "hit") return
    setCelebratePoints(lastOutcome.points > 0 ? lastOutcome.points : null)
    const timer = setTimeout(() => setCelebratePoints(null), 950)
    return () => clearTimeout(timer)
  }, [lastOutcome])

  // 保存通知は数秒で自動的に消す
  useEffect(() => {
    if (!saveNotice) return
    const timer = setTimeout(() => setSaveNotice(null), 3600)
    return () => clearTimeout(timer)
  }, [saveNotice])

  // けっか画面に入ったら お祝い演出
  const [resultCelebrate, setResultCelebrate] = useState(false)
  useEffect(() => {
    // 採点できなかった画面では祝わない(0 点を捏造しない方針と矛盾させない)
    if (screen !== "result" || sessionFailure) {
      setResultCelebrate(false)
      return
    }
    setResultCelebrate(true)
    const timer = setTimeout(() => setResultCelebrate(false), 1100)
    return () => clearTimeout(timer)
  }, [screen, sessionFailure])

  // ----- 画面記述 -----

  const remaining = Math.max(0, hazards.length - foundIds.length)
  // こたえあわせ・結果画面はサーバが数えた発見を正とする(0 件でも)。応答に無いときだけ画面の数え方
  // (どちらも同じ replayExplore)。0 件のときに画面側へ切り替えると、表示が食い違う。
  const discoveries = result?.discoveries ?? round.summary.replay.discoveries
  const resultFoundIds = discoveries.map((d) => d.hazardId)
  const resultUnderstoodIds = discoveries.filter((d) => d.understood).map((d) => d.hazardId)

  let title: string | undefined
  let onBack: (() => void) | undefined
  let headerRight: ReactNode
  let progress: { current: number; total: number } | undefined
  let content: ReactNode

  if (screen === "home") {
    content = (
      <HomeScreen
        onStart={() => {
          resetAll()
          navigate("select")
        }}
        onOpenRecords={() => navigate("records")}
        onExit={() => router.push("/landing")}
        onReplayGuide={() => setShowOnboarding(true)}
      />
    )
  } else if (screen === "select") {
    title = "しゃしんを えらぶ"
    onBack = () => navigate("home")
    content = <SelectScreen onPick={handleFileChange} thumbnail={file} />
  } else if (screen === "mask" && file) {
    title = "プライバシー かくにん"
    onBack = () => navigate("select")
    content = (
      <MaskConfirm
        file={file}
        onConfirm={(dataUrl, count) => {
          setMaskedUrl(dataUrl)
          setMaskedCount(count)
          navigate("pin")
        }}
        onCancel={() => navigate("select")}
      />
    )
  } else if (screen === "pin") {
    title = "ばしょを えらぶ"
    onBack = () => navigate("mask")
    content = (
      <div className="mx-auto flex w-full max-w-2xl min-h-0 flex-1 flex-col px-3 pb-3">
        <LocationPinPicker
          initial={pin ?? loadLastPin(userId) ?? undefined}
          autoLocate={photoSource === "camera" && !pin}
          onConfirm={(confirmed) => {
            setPin(confirmed)
            saveLastPin(userId, confirmed)
            navigate("consent")
          }}
        />
      </div>
    )
  } else if (screen === "consent") {
    title = "おくる まえに"
    onBack = () => navigate("pin")
    content = (
      <ConsentScreen
        error={error}
        disabled={busy || !maskedUrl || !pin}
        maskedUrl={maskedUrl}
        maskedCount={maskedCount}
        saveConsent={saveConsent}
        onSaveConsentChange={setSaveConsent}
        onConfirm={() => {
          if (maskedUrl && pin) void runAnalyze(pin, maskedUrl, saveConsent)
        }}
      />
    )
  } else if (screen === "analyzing") {
    title = "AIと かくにん中"
    content = <AnalyzingScreen imageUrl={maskedUrl} onCancel={cancelAnalyze} />
  } else if (screen === "mode") {
    title = "あそびかたを えらぶ"
    onBack = () => navigate("home")
    content = (
      <ModeSelectScreen
        accident={accident}
        canQuiz={quizItems.length > 0}
        streetCount={streetScenes.length}
        onStreet={() => navigate("street")}
        analysisMode={analysisMode}
        noHazardFollow={noHazardFollow}
        safeCount={safePoints.length}
        saveNotice={saveNotice}
        onExplore={() => {
          setMode("explore")
          resetPlay()
          navigate("explore")
        }}
        onQuiz={() => {
          setMode("quiz")
          navigate("quiz")
        }}
        onSafeHunt={() => navigate("safe")}
      />
    )
  } else if (screen === "street" && maskedUrl && streetScenes.length) {
    title = "もしも たいけん"
    onBack = () => navigate("mode")
    content = (
      <Suspense fallback={<p role="status" className="p-6 text-center font-bold">れんしゅうの みちを よみこんでいるよ</p>}>
        <StreetExperience
          imageUrl={maskedUrl}
          scenes={streetScenes}
          candidateCount={hazards.length}
          accident={accident}
          onDone={onBack}
        />
      </Suspense>
    )
  } else if (screen === "quiz" && maskedUrl) {
    title = "クイズモード"
    onBack = () => navigate("mode")
    content = (
      <div className="mx-auto flex w-full max-w-2xl min-h-0 flex-1 flex-col px-4 pb-4 pt-1">
        <HunterQuizPanel
          items={quizItems}
          imageUrl={maskedUrl}
          onComplete={(answers) => void finishQuizSession(answers)}
        />
      </div>
    )
  } else if (screen === "safe" && maskedUrl) {
    title = "あんぜん さがし"
    onBack = () => navigate("mode")
    content = (
      <SafeHuntCanvas
        imageUrl={maskedUrl}
        safePoints={safePoints}
        onDone={() => navigate("mode")}
      />
    )
  } else if (screen === "explore" && maskedUrl) {
    title = "きけんを さがせ！"
    // クイズ/あんぜんさがし と同じく モード選択へ戻す(解析結果を捨てない)
    onBack = () => navigate("mode")
    progress = { current: foundIds.length, total: hazards.length }
    content = (
      <ExploreScreen
        accident={accident}
        maskedUrl={maskedUrl}
        hazards={hazards}
        foundIds={foundIds}
        parentNotes={parentNotes}
        lastTap={round.state.lastTap}
        lastOutcome={lastOutcome}
        busy={busy}
        remaining={remaining}
        onTap={round.onTap}
        safeCount={safePoints.length}
        onSafeHunt={() => navigate("safe")}
        onFinish={() => void finishSession()}
        understoodIds={round.summary.understoodIds}
        magnifiers={{ left: round.summary.magnifiersLeft, budget: round.summary.budget }}
        outOfMagnifiers={round.summary.outOfMagnifiers}
        pending={round.pending}
        lastFound={round.lastFound}
        lastReason={round.state.lastReason}
        onReason={round.onReason}
      />
    )
  } else if (screen === "reveal" && maskedUrl) {
    title = "こたえあわせ"
    const toResult = () => {
      setDirection(1)
      setScreen("result")
    }
    onBack = revealFrom === "result" ? toResult : undefined
    content = (
      <AnswerRevealScreen
        imageUrl={maskedUrl}
        items={buildRevealItems(hazards, discoveries, parentNotes, { taps: exploreTaps, outcomes: round.summary.replay.outcomes })}
        accident={accident}
        doneLabel={revealFrom === "result" ? "けっかに もどる" : "けっかを みる"}
        onDone={toResult}
      />
    )
  } else if (screen === "result" && sessionFailure) {
    title = mode === "quiz" ? "クイズの けっか" : "たんけんの けっか"
    onBack = () => navigate("mode")
    content = (
      <SessionFailureScreen
        failure={sessionFailure}
        foundCount={mode === "quiz" ? null : foundIds.length}
        canReanalyze={Boolean(replayPhotoId || (pin && maskedUrl?.startsWith("data:")))}
        onRetryScoring={() => navigate(mode === "quiz" ? "quiz" : "explore")}
        onReanalyze={() => {
          // きろく再プレイ中は AI を呼ばず、きろくを取り直して新しい正解鍵をもらう(コスト 0)
          if (replayPhotoId) void startFromRecord(replayPhotoId)
          else if (maskedUrl?.startsWith("data:") && pin) void runAnalyze(pin, maskedUrl, false)
        }}
        onHome={() => {
          resetAll()
          navigate("home")
        }}
      />
    )
  } else if (screen === "result" && result) {
    title = mode === "quiz" ? "クイズの けっか" : "たんけんの けっか"
    const canOtherModes = quizItems.length > 0 || safePoints.length > 0 || streetScenes.length > 0
    content = (
      <div className="flex-1 overflow-y-auto px-4 pb-6 pt-2">
        <ResultCard
          score={result.score}
          matches={result.matches}
          total={result.total}
          comboMax={result.comboMax}
          showCombo={mode === "explore"}
          hazards={hazards}
          foundIds={mode === "explore" ? resultFoundIds : foundIds}
          missionsCompleted={result.missionsCompleted}
          persistError={result.persistError}
          accuracy={mode === "explore" ? result.accuracy : undefined}
          understood={mode === "explore" && result.rules >= 2 ? result.understood : undefined}
          magnifiersLeft={mode === "explore" ? result.magnifiersLeft : null}
          understoodIds={mode === "explore" ? resultUnderstoodIds : []}
          onReveal={
            mode === "explore" && maskedUrl && hazards.length > 0
              ? () => {
                  setRevealFrom("result")
                  setDirection(-1)
                  setScreen("reveal")
                }
              : undefined
          }
          onOtherModes={canOtherModes ? () => navigate("mode") : undefined}
          onOpenRecords={savedPhotoId ? () => navigate("records") : undefined}
          onRetry={() => {
            if (mode === "quiz") {
              setResult(null)
              navigate("quiz")
            } else {
              resetPlay()
              navigate("explore")
            }
          }}
          onNewPhoto={() => {
            resetAll()
            navigate("select")
          }}
        />
      </div>
    )
  } else if (screen === "records") {
    title = "たんけんの きろく"
    onBack = () => navigate("home")
    content = (
      <DangerMapScreen
        onBack={() => navigate("home")}
        onPlayNew={() => {
          resetAll()
          navigate("select")
        }}
        onReplay={startFromRecord}
      />
    )
  } else {
    // フォールバック(状態が壊れたとき)
    title = "きけんハンター"
    content = (
      <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6 text-center">
        <Mascot size="md" mood="think" />
        <p className="text-[15px] font-bold" style={{ color: C.inkSoft }}>
          まいごに なっちゃった…
        </p>
        <div className="w-full max-w-xs">
          <PrimaryCTA
            onClick={() => {
              resetAll()
              navigate("home")
            }}
          >
            ホームに もどる
          </PrimaryCTA>
        </div>
      </div>
    )
  }

  const variants = screenVariants(Boolean(reduce))

  // オンボーディング表示中はゲーム画面のかわりに絵本を出す
  if (showOnboarding) {
    return (
      <HunterShell>
        <Onboarding
          onDone={() => {
            markOnboardingSeen()
            setShowOnboarding(false)
          }}
          onSkip={() => {
            markOnboardingSeen()
            setShowOnboarding(false)
          }}
        />
      </HunterShell>
    )
  }

  return (
    <>
      <HunterShell
        title={title}
        onBack={onBack}
        headerRight={headerRight}
        progress={progress}
        onExit={() => router.push("/landing")}
      >
        <AnimatePresence mode="popLayout" custom={direction} initial={false}>
          <motion.div
            key={screen}
            custom={direction}
            variants={variants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={reduce ? { duration: 0.18 } : { duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="flex min-h-full flex-col"
          >
            {content}
          </motion.div>
        </AnimatePresence>
      </HunterShell>

      {/* 発見・達成のお祝い演出(装飾オーバーレイ) */}
      <Celebrate
        show={celebratePoints !== null || resultCelebrate}
        points={celebratePoints ?? undefined}
      />
    </>
  )
}

/* ------------------------------------------------------------------ *
 * ふりがな helper
 * ------------------------------------------------------------------ */

function R({ k, y }: { k: string; y: string }) {
  return (
    <ruby className="leading-none">
      {k}
      <rt className="text-[0.5em] font-bold">{y}</rt>
    </ruby>
  )
}

/* ------------------------------------------------------------------ *
 * home — たんけんノートの表紙
 * ------------------------------------------------------------------ */

function HomeScreen({
  onStart,
  onOpenRecords,
  onExit,
  onReplayGuide,
}: {
  onStart: () => void
  onOpenRecords: () => void
  onExit: () => void
  onReplayGuide: () => void
}) {
  const reduce = useReducedMotion()
  const rise = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] as const, delay },
        }

  return (
    <div className="relative flex min-h-full flex-col px-5 pb-5 pt-[max(env(safe-area-inset-top),14px)]">
      {/* 上部ユーティリティ */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onExit}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border-2 bg-white px-3.5 text-[13px] font-black active:translate-y-[2px] transition-transform ${tokens.cls.focus}`}
          style={{
            color: C.inkSoft,
            borderColor: "rgba(67,57,43,.12)",
            boxShadow: tokens.shadow.pressPaper,
          }}
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          ホーム
        </button>
        <button
          type="button"
          onClick={onReplayGuide}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border-2 bg-white px-3.5 text-[13px] font-black active:translate-y-[2px] transition-transform ${tokens.cls.focus}`}
          style={{
            color: C.inkSoft,
            borderColor: "rgba(67,57,43,.12)",
            boxShadow: tokens.shadow.pressPaper,
          }}
        >
          <BookOpen className="h-4 w-4" aria-hidden="true" />
          あそびかた
        </button>
      </div>

      <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center gap-5 py-5">
        <motion.div {...rise(0.02)}>
          <PhotoFrame tilt={-1.2}>
            <div className="relative aspect-[16/10] max-h-[29dvh] w-full overflow-hidden">
              <Image
                src="/images/hunter/onboarding-3.png"
                alt="親子とルペが、通学路の写真を指さしている絵"
                fill
                sizes="(max-width: 420px) 90vw, 380px"
                priority
                className="object-cover object-[50%_58%]"
                draggable={false}
              />
            </div>
          </PhotoFrame>
        </motion.div>

        <motion.div {...rise(0.06)} className="text-center">
          <h1
            className="inline-block text-[clamp(28px,8.5vw,36px)] font-black leading-tight tracking-wide"
            style={{
              color: C.ink,
              background: `linear-gradient(transparent 65%, ${C.sun}88 65% 94%, transparent 94%)`,
            }}
          >
            きけんハンター
          </h1>
          <p className="mt-3 text-[15px] font-bold leading-relaxed" style={{ color: C.ink }}>
            <R k="通学路" y="つうがくろ" />の しゃしんを よく <R k="見" y="み" />て、<br />
            「あぶないかも？」を タッチしよう！
          </p>
        </motion.div>

        <motion.div {...rise(0.1)} className="flex flex-col items-center gap-3">
          <PrimaryCTA onClick={onStart} className="px-3">
            <Images className="h-5 w-5 shrink-0" aria-hidden="true" />
            しゃしんで ぼうけんスタート
          </PrimaryCTA>
          <p className="text-center text-[13px] font-bold leading-relaxed" style={{ color: C.inkSoft }}>
            おうちの 人と、あんぜんな ばしょで あそぼう。
          </p>
          <PrimaryCTA variant="paper" size="md" onClick={onOpenRecords}>
            <MapIcon className="h-5 w-5" aria-hidden="true" />
            きろく・きけんマップ
          </PrimaryCTA>
          <a
            href="/safety-quest/hunter-practice"
            className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border-2 bg-white px-3 py-2 text-center text-[14px] font-black ${tokens.cls.focus}`}
            style={{ color: C.primaryStrong, borderColor: C.primaryStrong }}
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            見えない 角で れんしゅうする
          </a>
          <a
            href="/safety-quest/adventure"
            className={`inline-flex min-h-[44px] items-center gap-1 text-center text-[14px] font-black underline decoration-2 underline-offset-4 ${tokens.cls.focus}`}
            style={{ color: C.primaryStrong }}
          >
            しゃしんなしで ルペと ぼうけん
          </a>
        </motion.div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * select — どこを しらべる？
 * ------------------------------------------------------------------ */

function PhotoChoice({
  htmlFor,
  icon,
  label,
  sub,
  onChange,
  capture,
  tone,
}: {
  htmlFor: string
  icon: ReactNode
  label: string
  sub: string
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void
  capture?: "environment"
  tone: "green" | "sun"
}) {
  return (
    <div>
      <input
        id={htmlFor}
        type="file"
        accept="image/*"
        capture={capture}
        className="peer sr-only"
        aria-label={label}
        aria-describedby={`${htmlFor}-note`}
        onChange={onChange}
      />
      <label
        htmlFor={htmlFor}
        className="flex min-h-[100px] cursor-pointer items-center gap-3 rounded-[20px] border-2 px-4 py-3 transition-transform active:translate-y-[3px] peer-focus-visible:outline peer-focus-visible:outline-4 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-emerald-700"
        style={{
          background: tone === "sun" ? C.sunSoft : C.card,
          borderColor: tone === "sun" ? C.sun : "rgba(67,57,43,.12)",
          boxShadow: tone === "sun" ? tokens.shadow.pressSun : tokens.shadow.pressPaper,
        }}
      >
        <span
          aria-hidden="true"
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full"
          style={{
            background: tone === "green" ? C.primarySoft : C.sun,
            color: tone === "green" ? C.primaryStrong : C.ink,
          }}
        >
          {icon}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-[17px] font-black leading-tight" style={{ color: C.ink }}>
            {label}
          </span>
          <span id={`${htmlFor}-note`} className="text-[13px] font-bold leading-snug" style={{ color: C.inkSoft }}>
            {sub}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" style={{ color: C.ink }} />
      </label>
    </div>
  )
}

function SelectScreen({
  onPick,
  thumbnail,
}: {
  onPick: (event: React.ChangeEvent<HTMLInputElement>) => void
  thumbnail: File | null
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-5 pb-8 pt-3">
      <SpeechBubble mood="happy">
        いつもの みちで、きになる ところは あるかな？ しゃしんを 1まい えらんでね。
      </SpeechBubble>

      <div className="flex flex-col gap-4">
        <PhotoChoice
          htmlFor="hunter-photo-album"
          icon={<Images className="h-7 w-7" />}
          label="アルバムから"
          sub="おうちの 人と えらぼう"
          onChange={onPick}
          tone="sun"
        />
        <PhotoChoice
          htmlFor="hunter-photo-camera"
          icon={<Camera className="h-6 w-6" />}
          label="カメラで とる"
          sub="おとなが あんぜんな ばしょで とまって とってね"
          onChange={onPick}
          capture="environment"
          tone="green"
        />
      </div>

      {thumbnail && (
        <p className="break-all text-[13px] font-bold" style={{ color: C.inkSoft }}>
          えらんだ しゃしん: {thumbnail.name}
        </p>
      )}

      <PaperPanel className="px-4 py-3.5">
        <div className="flex items-start gap-2.5 text-[14px] font-bold leading-relaxed" style={{ color: C.ink }}>
          <Eye className="mt-1 h-5 w-5 shrink-0" aria-hidden="true" style={{ color: C.primaryStrong }} />
          <div>
            <p className="font-black">うつって いないかな？</p>
            <p className="mt-1">
              かお・なまえ・<R k="学校名" y="がっこうめい" />・おうちの
              <R k="入口" y="いりぐち" />・くるまの ナンバー
            </p>
            <p className="mt-1 text-[13px]" style={{ color: C.inkSoft }}>
              つぎの がめんで ぼかせるよ。まだ しゃしんは おくらないよ。
            </p>
          </div>
        </div>
      </PaperPanel>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * consent — AIに そうだんする まえに
 * ------------------------------------------------------------------ */

function ConsentScreen({
  error,
  disabled,
  maskedUrl,
  maskedCount,
  saveConsent,
  onSaveConsentChange,
  onConfirm,
}: {
  error: string | null
  disabled: boolean
  maskedUrl: string | null
  maskedCount: number
  saveConsent: boolean
  onSaveConsentChange: (next: boolean) => void
  onConfirm: () => void
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-2">
      <div className="flex flex-1 flex-col gap-4">
        {/* おくる写真の見える化(信頼) */}
        {maskedUrl ? (
          <div className="mx-auto w-full max-w-[300px]">
            <PhotoFrame tilt={1}>
              <div className="relative aspect-[4/3] w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={maskedUrl}
                  alt="AIに おくる、ぼかした しゃしん"
                  className="absolute inset-0 h-full w-full object-contain"
                  draggable={false}
                />
              </div>
            </PhotoFrame>
            <p className="mt-2 text-center text-[12px] font-bold" style={{ color: C.inkSoft }}>
              {maskedCount > 0
                ? `↑ この「ぼかした しゃしん」を おくるよ（ぼかし ${maskedCount}こ）`
                : "↑ この しゃしんを おくるよ（ぼかしは していないよ）"}
            </p>
          </div>
        ) : null}

        <PaperPanel className="px-4 py-4">
          <div className="flex items-start gap-3">
            <span
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
              style={{ background: C.primarySoft, color: C.primaryStrong }}
              aria-hidden="true"
            >
              <Lock className="h-5 w-5" />
            </span>
            <p className="text-[14.5px] font-bold leading-relaxed" style={{ color: C.ink }}>
              この しゃしんと、えらんだ ばしょを おくるよ。AIと しゃしんを しらべて、ちかくの じこの きろくも たしかめるよ。おうちの
              <R k="人" y="ひと" />と かくにんしてから すすんでね。
            </p>
          </div>
        </PaperPanel>

        {/* 保存同意(任意・既定オフ) */}
        <button
          type="button"
          role="switch"
          aria-checked={saveConsent}
          onClick={() => onSaveConsentChange(!saveConsent)}
          className={`flex items-center gap-3 rounded-[20px] border-2 bg-white px-4 py-3.5 text-left transition-colors ${tokens.cls.focus}`}
          style={{
            borderColor: saveConsent ? C.primary : "rgba(67,57,43,.12)",
            boxShadow: tokens.shadow.soft,
          }}
        >
          <span
            aria-hidden="true"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors"
            style={{
              background: saveConsent ? C.primary : "rgba(67,57,43,.08)",
              color: saveConsent ? "#fff" : C.inkSoft,
            }}
          >
            {saveConsent ? <Check className="h-5 w-5" strokeWidth={3} /> : <MapIcon className="h-5 w-5" />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[14.5px] font-black" style={{ color: C.ink }}>
              きろくに のこす
            </span>
            <span className="text-[12px] font-bold leading-snug" style={{ color: C.inkSoft }}>
              あとで <R k="危険" y="きけん" />マップで 見られて、もういちど あそべるよ。90<R k="日" y="にち" />で じどうで きえるよ。なくても OK
            </span>
          </span>
          {/* トグルの見た目(表示専用) */}
          <span
            aria-hidden="true"
            className="relative h-7 w-12 shrink-0 rounded-full transition-colors"
            style={{ background: saveConsent ? C.primary : "rgba(67,57,43,.16)" }}
          >
            <span
              className="absolute top-1 h-5 w-5 rounded-full bg-white transition-all"
              style={{ left: saveConsent ? 24 : 4, boxShadow: tokens.shadow.soft }}
            />
          </span>
        </button>

        {error && (
          <p
            role="alert"
            className="rounded-[14px] px-4 py-3 text-[13.5px] font-black"
            style={{ background: C.dangerSoft, color: C.danger }}
          >
            {error}
          </p>
        )}
      </div>

      {/* 小さい画面でも保存の説明とスイッチを読む前に送信ボタンが重ならないようにする。 */}
      <BottomBar className="static -mx-5 px-5">
        <PrimaryCTA variant="green" disabled={disabled} onClick={onConfirm}>
          <Sparkles className="h-5 w-5" aria-hidden="true" />
          OK！はじめる
        </PrimaryCTA>
      </BottomBar>
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * analyzing — 待ち時間は写真で予想。AIの進行度や検出内容は推測しない。
 * ------------------------------------------------------------------ */

const OBSERVATION_CARDS = [
  { label: "みつける", question: "みちの さきが 見えない ところは あるかな？" },
  { label: "よそうする", question: "もし じてんしゃが くるなら、どこから くるかな？" },
  { label: "かんがえる", question: "きみなら どこで とまって、なにを たしかめる？" },
] as const

function AnalyzingScreen({
  imageUrl,
  onCancel,
}: {
  imageUrl: string | null
  onCancel?: () => void
}) {
  const reduce = useReducedMotion()
  const [waitingLonger, setWaitingLonger] = useState(false)
  const [index, setIndex] = useState(0)
  const card = OBSERVATION_CARDS[index]

  useEffect(() => {
    const timer = setTimeout(() => setWaitingLonger(true), 30_000)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 pb-6 pt-1">
      <div className="flex items-center justify-center gap-2 text-[14px] font-bold" style={{ color: C.inkSoft }}>
        <motion.span
          aria-hidden="true"
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ background: C.primary }}
          animate={reduce ? undefined : { opacity: [1, 0.35, 1] }}
          transition={{ duration: 1.5, repeat: Infinity }}
        />
        <p role="status">
          {waitingLonger ? "まだ へんじを まっているよ。もどっても いいよ。" : "AIの へんじを まっているよ"}
        </p>
      </div>

      {imageUrl && (
        <div className="w-full">
          <PhotoFrame>
            {/* 予想の手がかりを隠さないよう、写真上に走査線も目印も描かない。 */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="しらべている しゃしん"
              className="mx-auto block max-h-[36dvh] w-full object-contain"
              draggable={false}
            />
          </PhotoFrame>
        </div>
      )}

      <PaperPanel tone="sun" className="w-full px-4 py-3.5">
        <div aria-live="polite" aria-atomic="true">
          <div className="flex items-center justify-between gap-2 text-[13px] font-black" style={{ color: C.ink }}>
            <span className="inline-flex items-center gap-1.5">
              <Lightbulb className="h-4 w-4" aria-hidden="true" />
              よそうメモ
            </span>
            <span>{index + 1} / {OBSERVATION_CARDS.length} ・ {card.label}</span>
          </div>
          <p className="mt-2 min-h-[3.25em] text-[17px] font-black leading-relaxed" style={{ color: C.ink }}>
            {card.question}
          </p>
        </div>
        <button
          type="button"
          className={`mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-full border-2 bg-white px-3 text-[14px] font-black active:translate-y-[2px] ${tokens.cls.focus}`}
          style={{ color: C.ink, borderColor: "rgba(67,57,43,.14)", boxShadow: tokens.shadow.pressPaper }}
          onClick={() => setIndex((i) => (i + 1) % OBSERVATION_CARDS.length)}
        >
          {index === OBSERVATION_CARDS.length - 1 ? "さいしょの メモへ" : "つぎの メモへ"}
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </PaperPanel>

      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className={`inline-flex min-h-[44px] items-center justify-center rounded-full border-2 bg-white/70 px-6 text-[14px] font-black active:translate-y-[2px] ${tokens.cls.focus}`}
          style={{ color: C.inkSoft, borderColor: "rgba(67,57,43,.14)" }}
        >
          やめて もどる
        </button>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * mode select — あそびかたを えらぶ
 * ------------------------------------------------------------------ */

function ModeCard({
  icon,
  title,
  desc,
  eyebrow,
  onClick,
  tone,
}: {
  icon: ReactNode
  title: string
  desc: string
  eyebrow?: string
  onClick: () => void
  tone: "green" | "sun" | "accent" | "night"
}) {
  // 白文字の説明文が読めるよう、緑/オレンジは濃いめの面にする(コントラスト確保)
  const bg = tone === "night" ? C.night : tone === "green" ? C.primaryStrong : tone === "sun" ? C.sun : C.accentStrong
  const fg = tone === "sun" ? C.ink : "#FFFFFF"
  const press =
    tone === "green"
      ? "0 4px 0 #075C3F"
      : tone === "sun"
        ? tokens.shadow.pressSun
        : tone === "night" ? "0 4px 0 #112C26" : "0 4px 0 #A44E06"
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full touch-manipulation items-center gap-3.5 rounded-[22px] px-4 py-4 text-left transition-transform active:translate-y-[4px] active:!shadow-none ${tokens.cls.focus}`}
      style={{ background: bg, color: fg, boxShadow: press }}
    >
      <span
        className="grid h-12 w-12 shrink-0 place-items-center rounded-full"
        style={{ background: "rgba(255,255,255,.28)" }}
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        {eyebrow ? (
          <span className="flex items-center gap-1 text-[12px] font-black leading-tight opacity-90">
            <CalendarDays className="h-3 w-3" aria-hidden="true" />
            {eyebrow}
          </span>
        ) : null}
        <span className="text-[17px] font-black leading-tight">{title}</span>
        <span className="text-[13px] font-bold leading-snug">{desc}</span>
      </span>
    </button>
  )
}

function ModeSelectScreen({
  accident,
  canQuiz,
  streetCount,
  onStreet,
  analysisMode,
  noHazardFollow,
  safeCount,
  saveNotice,
  onExplore,
  onQuiz,
  onSafeHunt,
}: {
  accident: HunterAccidentSummary | null
  canQuiz: boolean
  streetCount: number
  onStreet: () => void
  analysisMode: HunterAnalysisMode
  noHazardFollow: string | null
  safeCount: number
  saveNotice: SaveNotice
  onExplore: () => void
  onQuiz: () => void
  onSafeHunt: () => void
}) {
  const isGuide = analysisMode === "guide"
  const modeCards: Array<{
    mode: HunterDailyMode
    icon: ReactNode
    title: string
    desc: string
    onClick: () => void
    tone: "green" | "sun" | "accent"
  }> = []
  if (!isGuide) {
    modeCards.push({
      mode: "explore",
      icon: <Search className="h-6 w-6" strokeWidth={2.6} />,
      title: "たんけんモード",
      desc: "じぶんの目で あぶないところを さがす",
      onClick: onExplore,
      tone: "green",
    })
  }
  if (canQuiz) {
    modeCards.push({
      mode: "quiz",
      icon: <Lightbulb className="h-6 w-6" strokeWidth={2.6} />,
      title: "クイズモード",
      desc: isGuide ? "しゃしんとは べつの もんだいで れんしゅう" : "あんぜんな あるきかたを クイズで まなぶ",
      onClick: onQuiz,
      tone: "sun",
    })
  }
  if (safeCount > 0) {
    modeCards.push({
      mode: "safe",
      icon: <ShieldCheck className="h-6 w-6" strokeWidth={2.6} />,
      title: "あんぜん さがし",
      desc: "この みちの「あんしんの くふう」を さがす",
      onClick: onSafeHunt,
      tone: "accent",
    })
  }
  const dailyMission = pickDailyMission(new Date(), modeCards.map((card) => card.mode))
  const orderedCards = dailyMission
    ? [...modeCards].sort(
        (a, b) =>
          Number(b.mode === dailyMission.mode) - Number(a.mode === dailyMission.mode),
      )
    : modeCards

  return (
    <div className="mx-auto flex w-full max-w-md min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-6 pt-2">
      <SpeechBubble mood={isGuide ? "happy" : "cheer"}>
        {isGuide
          ? "しゃしんでは きけんを たしかめられなかったよ。見えていない きけんも あるよ。"
          : dailyMission
            ? `きょうの 3分ミッションは「${dailyMission.title}」。${dailyMission.detail}`
            : "じゅんび かんりょう！ どの あそびかたに する？"}
      </SpeechBubble>

      {/* 保存の控えめな通知 */}
      <AnimatePresence>
        {saveNotice && (
          <motion.p
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="status"
            className="rounded-[14px] px-4 py-2.5 text-[12.5px] font-black"
            style={{
              background: saveNotice === "error" ? C.dangerSoft : saveNotice === "skipped" ? C.sunSoft : C.primarySoft,
              color: saveNotice === "error" ? C.danger : saveNotice === "skipped" ? C.ink : C.primaryStrong,
            }}
          >
            {saveNotice === "ok"
              ? "きろくに のこしたよ！あとで 危険マップで 見られるよ"
              : saveNotice === "skipped"
                ? "しゃしんで きけんを たしかめられず、きろくには のこさなかったよ"
                : "きろくの ほぞんに しっぱいしたよ(あそびは そのまま できるよ)"}
          </motion.p>
        )}
      </AnimatePresence>

      {/* ガイドモード: 肯定フォロー(豆知識) */}
      {isGuide && noHazardFollow ? (
        <PaperPanel tone="sun" className="px-4 py-3.5">
          <p className="flex items-start gap-2.5 text-[14px] font-bold leading-relaxed" style={{ color: C.ink }}>
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0" style={{ color: C.sunDeep }} aria-hidden="true" />
            <span>
              <R k="豆知識" y="まめちしき" />
              ：{noHazardFollow}
            </span>
          </p>
        </PaperPanel>
      ) : null}

      {streetCount > 0 ? (
        <ModeCard
          icon={<Layers className="h-6 w-6" strokeWidth={2.5} />}
          title="もしも たいけん"
          desc={`しゃしんを ヒントに つくった みちで れんしゅう・${streetCount}ばめん`}
          tone="night"
          onClick={onStreet}
        />
      ) : !isGuide ? (
        <p className="text-sm font-bold" style={{ color: C.inkSoft }}>
          この しゃしんでは、もしもの ばめんを つくれなかったよ。しゃしんを よく 見て さがしてね。
        </p>
      ) : null}

      {accident && <CareCard accident={accident} />}

      <div className="flex flex-col gap-3">
        {orderedCards.map((card) => (
          <ModeCard
            key={card.mode}
            icon={card.icon}
            title={card.title}
            desc={card.desc}
            eyebrow={card.mode === dailyMission?.mode ? "きょうの おすすめ・3分" : undefined}
            onClick={card.onClick}
            tone={card.tone}
          />
        ))}
      </div>
    </div>
  )
}
