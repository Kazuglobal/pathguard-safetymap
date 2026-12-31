"use client"

// =============================================
// きけんハンター たんけん: タップした場所に輪、写真の下にひとこと
// 大きな文字で手がかりを隠さず、画面端でのタップも同じように伝える。
// 否定しない・断定しない(はずれでも「つぎは どこかな？」)。
// =============================================

import { motion, useReducedMotion } from "framer-motion"
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react"

import type { HunterDirection, HunterTemperature } from "@/lib/hunter/types"

import { tokens } from "./theme"

const C = tokens.color

export type FeedbackKind = "hit" | "near" | "miss" | "again"

export interface TapFeedback {
  readonly key: number
  readonly kind: FeedbackKind
  readonly temperature?: HunterTemperature
  readonly direction?: HunterDirection | null
}

/** 結果ごとの前向きメッセージ。 */
export const FEEDBACK_MESSAGES: Record<FeedbackKind, string> = {
  hit: "よく きづいたね！",
  near: "おしい！もう ちょっと！",
  miss: "つぎは どこかな？",
  again: "そこは もう みつけたよ！",
}

const CHIP: Record<FeedbackKind, { bg: string; fg: string }> = {
  hit: { bg: C.primaryStrong, fg: "#FFFFFF" },
  near: { bg: C.sun, fg: C.ink },
  miss: { bg: "#FFFFFF", fg: C.ink },
  again: { bg: C.primarySoft, fg: C.primaryStrong },
}

export const TEMPERATURE_LABEL: Record<HunterTemperature, string> = {
  hot: "あったかい！",
  warm: "ちょっと あったかい",
  cold: "つめたい…",
}

const DIRECTION_ICON: Record<HunterDirection, typeof ArrowUp> = {
  up: ArrowUp,
  down: ArrowDown,
  left: ArrowLeft,
  right: ArrowRight,
}

/** タップ座標にだけ出る短い波紋。次の手がかりや理由のふちどりは隠さない。 */
export function TapPulse({ feedback, position }: {
  feedback: TapFeedback
  position: { left: string; top: string }
}) {
  const reduce = useReducedMotion()
  return (
    <motion.span
      aria-hidden="true"
      key={feedback.key}
      className="pointer-events-none absolute z-[5] -ml-5 -mt-5 h-10 w-10 rounded-full"
      initial={reduce ? { opacity: 1 } : { opacity: 1, scale: 0.5 }}
      animate={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.6 }}
      transition={{ duration: reduce ? 0.25 : 0.48, ease: "easeOut" }}
      style={{
        ...position,
        border: "3px solid #fff",
        boxShadow: `0 0 0 2px ${feedback.kind === "hit" ? C.primaryStrong : C.night}`,
      }}
    />
  )
}

export function ExploreTapFeedback({ feedback, showHint }: { feedback: TapFeedback; showHint: boolean }) {
  const Icon = feedback.direction ? DIRECTION_ICON[feedback.direction] : null
  const hint = showHint && (feedback.kind === "near" || feedback.kind === "miss") && feedback.temperature
  return (
    <span
      aria-hidden="true"
      className="inline-flex min-h-9 items-center justify-center gap-1 rounded-xl px-2.5 text-[14px] font-black leading-snug"
      style={{ background: CHIP[feedback.kind].bg, color: CHIP[feedback.kind].fg }}
    >
      {hint && Icon ? <Icon strokeWidth={3} className="h-5 w-5 shrink-0" aria-hidden="true" /> : null}
      {hint ? TEMPERATURE_LABEL[hint] : FEEDBACK_MESSAGES[feedback.kind]}
    </span>
  )
}
