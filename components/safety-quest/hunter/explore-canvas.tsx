"use client"

// =============================================
// きけんハンター 探索モード 中心UI
// アップ写真の上をタップして危険を見つける。
//
//  - object-contain のレターボックスを考慮してタップ/オーバーレイを補正
//    (lib/hunter/image-geometry)。縦長写真でもズレない。
//  - 段階ヒント: Lv1 あったかい・つめたい+方向 → Lv2 focus が光る → Lv3 当たり枠を点線で開示。
//    ヒントに数えるのは「間をあけた はずれ」だけ。答えの枠(Lv3)は時間だけで出す(連打で引き出せない)。
//    自動発見はしない(最後は必ず子のタップ)。
//  - 当たったら、その危険の範囲をふちどる(理由の3択はこの下の画面が出す。説明はそのあと)。
//  - 写真は動かさない。レンズを開くと写真とは別の小窓だけを拡大。決定するまでは採点しない。
// =============================================

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ScanSearch, Sparkles, X, ZoomIn } from "lucide-react"

import type { HunterDirection, HunterHazard, HunterParentNote, HunterPoint, HunterTap, HunterTapOutcome } from "@/lib/hunter/types"
import { anchorOf } from "@/lib/hunter/hit-zone"
import { containRect, toContainerPct, toImageCoords, type Size } from "@/lib/hunter/image-geometry"
import { computeHintLevel, selectHintTarget } from "@/lib/hunter/hint"
import { photoAspectRatio } from "@/lib/hunter/photo-aspect"

import { ExploreHintOverlay } from "./explore-hint-overlay"
import { ExploreTapFeedback, TapPulse, TEMPERATURE_LABEL, type FeedbackKind, type TapFeedback } from "./explore-tap-feedback"
import { HitKey, HitOutline } from "./hit-outline"
import { ObservationLens } from "./observation-lens"
import { Celebrate, PhotoFrame, StampSeal, tokens } from "./theme"
import { useContainerBox } from "./use-container-box"

export interface ExploreCanvasProps {
  imageUrl: string
  hazards: readonly HunterHazard[]
  foundIds: readonly string[]
  parentNotes?: readonly HunterParentNote[]
  onTap: (tap: HunterTap) => void
  /** 直近のタップ位置(画像内相対 0..1)。フィードバック/ヒントのアンカー。 */
  lastTap?: HunterTap | null
  lastOutcome?: HunterTapOutcome | null
  /** 理由まで分かった危険(スタンプが「わかった」になる)。 */
  understoodIds?: readonly string[]
  /** ふちどる危険(理由の答え待ち・答えた直後)。 */
  activeHazardId?: string | null
  activeTone?: "accent" | "green"
  /** 理由の3択を開いている間などは、何もしていない時間を数えない。 */
  paused?: boolean
  /** 虫めがねを使い切った(タップを受け付けない)。 */
  locked?: boolean
  /** HUD の右に出すもの(虫めがねメーター)。 */
  hudExtra?: ReactNode
  /** 写真の上に重ねるもの(おしまいの案内など)。 */
  overlay?: ReactNode
  /** 写真(タップ面)の読み上げ名。あんぜん さがし で差し替える。 */
  surfaceLabel?: string
  /** 見つけたスタンプの読み上げ名。 */
  foundLabel?: (title: string, understood: boolean) => string
  /** 写真の下に出す操作のヒント。 */
  guideText?: string
}

export const DANGER_SURFACE_LABEL = "しゃしんの上を タップして、きけんを さがそう"
const DEFAULT_GUIDE = "あぶないと おもう ところを タップ！"
const defaultFoundLabel = (title: string, understood: boolean) =>
  `みつけた きをつけるところ: ${title}${understood ? "（りゆうも わかった）" : ""}`

/** キーボードの照準を 1 回で動かす量(Shift で大きく)。 */
const TAP_SLOP_PX = 8
const CURSOR_STEP = 0.05
const CURSOR_STEP_BIG = 0.15
const ARROW_DELTA: Record<string, { dx: number; dy: number }> = {
  ArrowLeft: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
  ArrowUp: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
}

/** 読み上げ用のくわしい文(表示チップは短く、SRにはあたたかく)。 */
const ANNOUNCE: Record<FeedbackKind, string> = {
  hit: "みつけたね！",
  near: "おしい！もう ちょっと！",
  miss: "つぎは どこかな？さがそう！",
  again: "そこは もう みつけたよ！",
}

const LOCKED_ANNOUNCE = "むしめがねを ぜんぶ つかったよ！こたえあわせを しよう。"

const DIRECTION_JP: Record<HunterDirection, string> = {
  up: "うえ",
  down: "した",
  left: "ひだり",
  right: "みぎ",
}

const C = tokens.color

function feedbackKind(outcome: HunterTapOutcome): FeedbackKind {
  if (outcome.result === "hit") return "hit"
  if (outcome.alreadyFound === true) return "again"
  return outcome.result
}

/** ヒントに数える はずれか(連打・見つけ済みの再タップは数えない)。 */
function countsAsMiss(outcome: HunterTapOutcome): boolean {
  return outcome.result !== "hit" && outcome.alreadyFound !== true && outcome.deliberate !== false
}

export function ExploreCanvas(props: ExploreCanvasProps) {
  const { imageUrl, hazards, foundIds, onTap, lastTap, lastOutcome } = props
  const { understoodIds = [], activeHazardId = null, activeTone = "accent", paused = false, locked = false } = props

  const reduce = useReducedMotion()
  const containerRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const pointer = useRef<{ id: number; x: number; y: number; point: HunterPoint; lens: boolean } | null>(null)
  const skipClick = useRef(false)
  const [looking, setLooking] = useState(false)
  const box = useContainerBox(containerRef)
  const [imageFailed, setImageFailed] = useState(false)
  const [natural, setNatural] = useState<Size | null>(null)
  const [feedback, setFeedback] = useState<TapFeedback | null>(null)
  const feedbackSeqRef = useRef(0)
  const [missStreak, setMissStreak] = useState(0)
  const [idleMs, setIdleMs] = useState(0)
  const [cursor, setCursor] = useState({ x: 0.5, y: 0.5 })
  const [keyboardMode, setKeyboardMode] = useState(false)
  const surfaceLabel = props.surfaceLabel ?? DANGER_SURFACE_LABEL
  const foundLabel = props.foundLabel ?? defaultFoundLabel
  const describedById = useId()

  const foundSet = useMemo(() => new Set(foundIds), [foundIds])
  const understoodSet = useMemo(() => new Set(understoodIds), [understoodIds])
  const remaining = Math.max(0, hazards.length - foundSet.size)
  const contain = useMemo(() => (natural && box ? containRect(natural, box) : null), [natural, box])
  const blocked = locked || paused || remaining === 0 || imageFailed || !contain
  const inspecting = looking && !blocked
  // 理由を選んだあとも次のタップまで、同じ写真上に2つの位置を残す。
  const shownId = activeHazardId ?? (lastTap && lastOutcome?.result === "hit" ? lastOutcome.hazardId : null)
  const activeHazard = shownId ? hazards.find((h) => h.id === shownId) ?? null : null
  const localized = activeTone === "green" || Boolean(props.parentNotes?.some(
    (note) => note.hazardId === shownId && note.localized === true,
  ))

  /** 画像内相対座標 → 枠に対する % 位置。 */
  const place = useCallback(
    (rel: { x: number; y: number }) => {
      if (!contain || !box) return { left: `${rel.x * 100}%`, top: `${rel.y * 100}%` }
      const pct = toContainerPct(rel, contain, box)
      return { left: `${pct.leftPct}%`, top: `${pct.topPct}%` }
    },
    [contain, box],
  )

  // 発見が進んだら idle タイマーをリセット(ヒント抑止)
  useEffect(() => {
    setIdleMs(0)
  }, [foundSet.size])

  // idle 時間を 1 秒ごとに加算(全発見後・答え待ち・おしまいの後は止める)
  useEffect(() => {
    if (blocked) return
    const timer = setInterval(() => {
      if (!document.hidden) setIdleMs((ms) => ms + 1000)
    }, 1000)
    return () => clearInterval(timer)
  }, [blocked])

  // タップ結果フィードバック + missStreak 更新
  useEffect(() => {
    if (!lastOutcome) return
    if (lastOutcome.result === "hit") setMissStreak(0)
    else if (countsAsMiss(lastOutcome)) setMissStreak((n) => n + 1)

    feedbackSeqRef.current += 1
    setFeedback({
      key: feedbackSeqRef.current,
      kind: feedbackKind(lastOutcome),
      temperature: lastOutcome.temperature,
      direction: lastOutcome.direction ?? null,
    })
    const timer = setTimeout(() => {
      setFeedback((current) => (current && current.key === feedbackSeqRef.current ? null : current))
    }, 1600)
    return () => clearTimeout(timer)
  }, [lastOutcome])

  const hintLevel = computeHintLevel(missStreak, idleMs, remaining)
  const hintTarget = useMemo(() => {
    if (hintLevel < 2 || remaining <= 0 || paused || locked) return null
    return selectHintTarget(lastTap ?? null, hazards, foundSet)
  }, [hintLevel, remaining, paused, locked, lastTap, hazards, foundSet])

  // スクリーンリーダー向けの読み上げ要約(温度+方向、または発見)。
  // この領域は写真(role=button)の外にあるので、おしまいの案内もここで読み上げる。
  const announcement = useMemo(() => {
    if (locked) return paused ? "こたえを まとめているよ。" : LOCKED_ANNOUNCE
    if (inspecting) return "しゃしんを なぞって、しらべる ところを えらぼう。"
    if (!feedback) return ""
    if (feedback.kind === "hit") return ANNOUNCE.hit
    if (feedback.kind === "near" && feedback.direction && lastOutcome?.deliberate) {
      return `おしい！${DIRECTION_JP[feedback.direction]}のほうを みてね。`
    }
    if (hintLevel >= 1 && feedback.temperature && (feedback.kind === "near" || feedback.kind === "miss")) {
      const dir = feedback.direction ? `、${DIRECTION_JP[feedback.direction]}のほう` : ""
      return `${TEMPERATURE_LABEL[feedback.temperature]}${dir}`
    }
    return ANNOUNCE[feedback.kind]
  }, [feedback, hintLevel, locked, paused, inspecting, lastOutcome])

  const pointAt = (clientX: number, clientY: number) => {
    const el = containerRef.current
    if (!el || blocked || !natural) return null
    // 回転直後・アニメ中は ResizeObserver より先にタップが届く。現在の箱から再計算する。
    const rect = el.getBoundingClientRect()
    return toImageCoords(clientX, clientY, rect, containRect(natural, { w: rect.width, h: rect.height }))
  }

  // 拡大はヒントでも採点でもない。クリック・ドラッグ・キャンセルで虫めがねを減らさない。
  const toggleLens = () => {
    pointer.current = null
    if (!inspecting) {
      if (blocked) return
      if (!keyboardMode) setCursor(lastTap ?? { x: 0.5, y: 0.5 })
      setFeedback(null)
    }
    setLooking(!inspecting)
    containerRef.current?.focus({ preventScroll: true })
  }
  const submitPoint = (point: HunterPoint, precise: boolean) => {
    if (!natural || blocked) return
    onTap({
      x: point.x, y: point.y, photoAspect: natural.w / natural.h,
      ...(precise ? { precise: true } : {}),
    })
  }
  const cancelPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerId === pointer.current?.id) pointer.current = null
  }
  const checkAim = () => {
    if (blocked || pointer.current !== null) return
    if (inspecting) toggleLens()
    submitPoint(cursor, true)
  }
  const nudge = (dx: number, dy: number) => {
    if (!contain || !inspecting || pointer.current) return
    setCursor((c) => ({
      x: Math.min(1, Math.max(0, c.x + dx / contain.drawW)),
      y: Math.min(1, Math.max(0, c.y + dy / contain.drawH)),
    }))
  }

  // キーボード: やじるしキーで照準を動かし、Enter/Space でその場所をしらべる
  // (写真の中央しか押せないと、虫めがねを同じ場所で使い切ってしまうため)。
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (blocked) return
    if (event.key === "Escape" && inspecting) {
      event.preventDefault()
      toggleLens()
      return
    }
    const delta = ARROW_DELTA[event.key]
    if (delta) {
      event.preventDefault()
      if (inspecting && event.altKey) {
        nudge(delta.dx, delta.dy)
        return
      }
      const step = event.shiftKey ? CURSOR_STEP_BIG : inspecting ? CURSOR_STEP / 3 : CURSOR_STEP
      setKeyboardMode(true)
      setCursor((c) => ({
        x: Math.min(1, Math.max(0, c.x + delta.dx * step)),
        y: Math.min(1, Math.max(0, c.y + delta.dy * step)),
      }))
      return
    }
    if (event.key !== "Enter" && event.key !== " ") return
    event.preventDefault()
    setKeyboardMode(true)
    // 写真を読めていないとき・押しっぱなし(キーの自動くり返し)では しらべない
    // (マウスと同じく、写真の外を押しても虫めがねを減らさない)
    if (!event.repeat) checkAim()
  }

  // おしまいの後は「つぎは どこかな？」やヒントを出さない(もうタップできないため)
  const visibleFeedback = locked || inspecting ? null : feedback
  const isHit = visibleFeedback?.kind === "hit"
  // 答え待ちの危険はスタンプではなく、ふちどりで見せる
  const stamped = hazards.filter((h) => foundSet.has(h.id) && h.id !== shownId)

  return (
    <div style={{ position: "relative", width: "100%" }}>
      {/* スクリーンリーダー向け: タップ結果と方向ヒントを読み上げる */}
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>

      <Celebrate show={Boolean(isHit)} />

      <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 text-sm font-black" style={{ color: C.night }}>
          {remaining ? <ScanSearch size={19} aria-hidden="true" /> : <Sparkles size={19} aria-hidden="true" />}
          {remaining ? <>あと <strong className="text-xl tabular-nums">{remaining}</strong>こ</> : "ぜんぶ みつけた！"}
        </div>
        {props.hudExtra}
      </div>

      <span id={describedById} className="sr-only">
        やじるしキーで しらべる ばしょを うごかして、エンターキーで しらべよう。
        {inspecting ? "エスケープキーで レンズを とじよう。" : null}
      </span>
      <PhotoFrame tape={false}>
        <div
          ref={containerRef}
          role="button"
          tabIndex={0}
          aria-label={surfaceLabel}
          aria-describedby={describedById}
          aria-disabled={blocked || undefined}
          onClick={(event) => {
            // PointerEvent がない環境・支援技術用。端末が合成した click は二重に数えない。
            if (skipClick.current) {
              skipClick.current = false
              return
            }
            if (inspecting || event.button !== 0) return
            const point = pointAt(event.clientX, event.clientY)
            if (point) submitPoint(point, true)
          }}
          onPointerDown={(event) => {
            skipClick.current = true
            pointer.current = null
            if (blocked || event.button !== 0 || !event.isPrimary) return
            setKeyboardMode(false)
            const point = pointAt(event.clientX, event.clientY)
            if (!point) return
            event.currentTarget.setPointerCapture?.(event.pointerId)
            pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, point, lens: inspecting }
            if (inspecting) setCursor(point)
          }}
          onPointerMove={(event) => {
            const start = pointer.current
            if (!start || event.pointerId !== start.id) return
            if (start.lens && inspecting) {
              const point = pointAt(event.clientX, event.clientY)
              if (point) setCursor(point)
            } else if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP_PX) {
              pointer.current = null
            }
          }}
          onPointerUp={(event) => {
            const start = pointer.current
            if (!start || start.id !== event.pointerId) return
            pointer.current = null
            const point = pointAt(event.clientX, event.clientY)
            if (!point || start.lens !== inspecting || event.button !== 0) return
            if (inspecting) {
              // 最後の move と指が離れた位置が異なる端末でも、レンズの中心と採点を一致させる。
              setCursor(point)
            } else if (Math.hypot(event.clientX - start.x, event.clientY - start.y) <= TAP_SLOP_PX) {
              // 指を離すときの揺れや、タッチ後に丸められた合成 click の座標ではなく押した瞬間。
              submitPoint(start.point, event.pointerType !== "touch")
            }
          }}
          onPointerCancel={cancelPointer}
          onLostPointerCapture={cancelPointer}
          onContextMenu={(event) => { if (inspecting) event.preventDefault() }}
          onKeyDown={handleKeyDown}
          className={tokens.cls.focus}
          style={{
            position: "relative",
            width: "100%",
            // 写真の比率に合わせる(縦長写真で的が小さくならないように)。座標変換は箱サイズから都度計算。
            aspectRatio: photoAspectRatio(natural),
            maxHeight: "min(62dvh, 560px)",
            marginInline: "auto",
            cursor: blocked ? "default" : inspecting ? "crosshair" : "pointer",
            userSelect: "none",
            // iOS Safari のダブルタップ拡大を抑止(外したとき同じ場所を連打する子が多い)
            touchAction: inspecting ? "none" : "manipulation",
            WebkitTouchCallout: "none",
            WebkitTapHighlightColor: "transparent",
          }}
        >
          {imageFailed ? (
            <ImageFailed />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imageRef}
              src={imageUrl}
              alt="つうがくろの しゃしん"
              draggable={false}
              onError={() => setImageFailed(true)}
              onLoad={(e) => {
                const img = e.currentTarget
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setNatural({ w: img.naturalWidth, h: img.naturalHeight })
                }
              }}
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none" }}
            />
          )}

          <ExploreHintOverlay level={hintLevel} target={inspecting ? null : hintTarget} contain={contain} box={box} />
          {!inspecting && activeHazard && !activeHazardId && foundSet.has(activeHazard.id) && (
            <span className="sr-only" role="img" aria-label={foundLabel(activeHazard.type, understoodSet.has(activeHazard.id))} />
          )}
          {!inspecting && !locked && (
            <HitOutline hazard={activeHazard} tap={lastTap} contain={contain} box={box} tone={activeTone} localized={localized} />
          )}

          {/* 発見済みマーカー(スタンプ)は focus の上に押す。◎=りゆうも わかった / ○=ばしょを みつけた。
              位置合わせは外側の div、動きは内側の motion.div(framer の transform に中央寄せを上書きさせない) */}
          {!inspecting && stamped.map((hazard) => {
            const understood = understoodSet.has(hazard.id)
            return (
              <div
                key={hazard.id}
                aria-label={foundLabel(hazard.type, understood)}
                role="img"
                style={{
                  position: "absolute",
                  ...place(anchorOf(hazard)),
                  transform: "translate(-50%, -50%)",
                  zIndex: 3,
                  pointerEvents: "none",
                }}
              >
                <motion.div
                  initial={reduce ? { opacity: 0 } : { scale: 2.1, opacity: 0, rotate: 14 }}
                  animate={reduce ? { opacity: 1 } : { scale: 1, opacity: 1, rotate: -6 }}
                  transition={reduce ? { duration: 0.2 } : { type: "spring", stiffness: 380, damping: 20 }}
                  style={{ filter: "drop-shadow(0 3px 6px rgba(38,65,59,.4))" }}
                >
                  <StampSeal size={36} label={understood ? "◎" : "○"} tone={understood ? "green" : "accent"} />
                </motion.div>
              </div>
            )
          })}

          {visibleFeedback && lastTap ? <TapPulse feedback={visibleFeedback} position={place(lastTap)} /> : null}
          {inspecting && contain && box ? (
            <ObservationLens source={imageRef} aim={cursor} contain={contain} box={box} />
          ) : keyboardMode && !blocked ? <KeyboardCursor style={place(cursor)} /> : null}
          {props.overlay}
        </div>
      </PhotoFrame>

      {!inspecting && !locked && lastTap && activeHazard && (
        <HitKey localized={localized} tone={activeTone} assisted={lastOutcome?.matchKind === "assisted"} />
      )}

      {/* 操作とヒントは写真の外へ。下端の側溝・足もとや、小さな手がかりを隠さない。 */}
      {!blocked ? (
        <div className="mt-2.5 flex min-h-[46px] items-center justify-between gap-2" style={{ color: C.night }}>
          {inspecting ? (
            <button
              type="button"
              onClick={checkAim}
              className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-2xl text-[15px] font-black text-white active:translate-y-0.5 ${tokens.cls.focus}`}
              style={{ background: C.primaryStrong, boxShadow: "0 3px 0 #07543e" }}
            >
              <Check size={18} aria-hidden="true" />
              ここを しらべる
            </button>
          ) : visibleFeedback ? (
            <ExploreTapFeedback feedback={visibleFeedback} showHint={hintLevel >= 1 || (visibleFeedback.kind === "near" && lastOutcome?.deliberate === true)} />
          ) : (
            <span className="text-[14px] font-black leading-snug">
              {hintLevel === 3 ? "てんせんの なかを みてみよう" : hintLevel === 2 ? "ひかる ところに ちゅうもく！" : props.guideText ?? DEFAULT_GUIDE}
            </span>
          )}
          <button
            type="button"
            onClick={toggleLens}
            aria-pressed={inspecting}
            aria-label={inspecting ? "3ばい レンズを とじる" : "3ばい レンズ"}
            className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-2xl border-2 px-2.5 text-[14px] font-black active:translate-y-0.5 ${tokens.cls.focus}`}
            style={{
              background: inspecting ? C.night : C.card,
              color: inspecting ? "white" : C.night,
              borderColor: C.night,
              boxShadow: `0 2px 0 ${C.night}`,
            }}
          >
            {inspecting ? <X size={17} aria-hidden="true" /> : <ZoomIn size={17} aria-hidden="true" />}
            {inspecting ? "とじる" : "3ばい レンズ"}
          </button>
        </div>
      ) : null}
      {inspecting ? (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-1 text-sm font-bold" style={{ color: C.night }}>
          <span>すこし ずらす</span>
          {([["left", ArrowLeft, -1, 0], ["up", ArrowUp, 0, -1], ["down", ArrowDown, 0, 1], ["right", ArrowRight, 1, 0]] as const)
            .map(([direction, Icon, dx, dy]) => (
              <button
                key={direction} type="button" aria-label={`${DIRECTION_JP[direction]}に すこし ずらす`}
                onClick={() => nudge(dx, dy)}
                className={`grid h-11 w-11 place-items-center rounded-xl border-2 bg-white active:translate-y-0.5 ${tokens.cls.focus}`}
              >
                <Icon size={20} aria-hidden="true" />
              </button>
            ))}
        </div>
      ) : null}
    </div>
  )
}

function ImageFailed() {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        color: "#BFD2C9",
        textAlign: "center",
        padding: 16,
      }}
    >
      <span aria-hidden="true" style={{ fontSize: 40 }}>
        🖼️
      </span>
      <span style={{ fontSize: 15, fontWeight: 800 }}>しゃしんを よみこめませんでした</span>
    </div>
  )
}

function KeyboardCursor({ style }: { style: { left: string; top: string } }) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        ...style,
        width: 44,
        height: 44,
        marginLeft: -22,
        marginTop: -22,
        borderRadius: "50%",
        border: "3px solid #FFFFFF",
        boxShadow: "0 0 0 3px rgba(38,65,59,.85)",
        zIndex: 7,
        pointerEvents: "none",
        display: "grid",
        placeItems: "center",
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#FFFFFF", boxShadow: "0 0 0 2px rgba(38,65,59,.85)" }} />
    </div>
  )
}
