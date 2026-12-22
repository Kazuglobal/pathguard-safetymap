"use client"

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { LP_EYE_ACTIONS } from "@/lib/lp-experience"
import s from "./eye-level.module.css"

const SHORT_PRESS_MS = 500
const REMINDER_MS = 3000

interface HoldButtonProps {
  label: string
  hint: string
  icon: ReactNode
  ringRef: RefObject<HTMLSpanElement | null>
  onHold: (holding: boolean) => void
  /** 押し続けなくても終わりまで進める。読み上げソフトなどの操作(ポインターなしの click)・短く2回押したとき・動きを減らす設定で呼ぶ */
  onSkip: () => void
  pressOnly: boolean
}

/** 押している間だけ進むボタン。短く押したときは「押しつづけて」と伝える */
export function HoldButton({ label, hint, icon, ringRef, onHold, onSkip, pressOnly }: HoldButtonProps) {
  const [reminding, setReminding] = useState(false)
  const pressedAt = useRef<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pointerUsed = useRef(false)
  const shortPresses = useRef(0)
  const releaseKeys = useRef<(() => void) | null>(null)

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const start = () => {
    pressedAt.current = performance.now()
    onHold(true)
  }
  const end = () => {
    if (pressedAt.current === null) return
    const short = performance.now() - pressedAt.current < SHORT_PRESS_MS
    pressedAt.current = null
    onHold(false)
    if (!short) {
      shortPresses.current = 0
      return
    }
    shortPresses.current += 1
    // 読み上げソフトの「ダブルタップ」は、とても短く押したのと同じに届く。2回続いたら、長押しできない人とみて自動で進める
    if (shortPresses.current >= 2) {
      shortPresses.current = 0
      onSkip()
      return
    }
    setReminding(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setReminding(false), REMINDER_MS)
  }

  /** 押したまま場面が変わるとボタンが消え、続きのキー入力でページが流れてしまう。離すまで、画面全体でキーの既定の動きを止める */
  const guardKeys = () => {
    if (releaseKeys.current) return
    const block = (event: globalThis.KeyboardEvent) => { if (event.key === " " || event.key === "Enter") event.preventDefault() }
    const release = () => {
      window.removeEventListener("keydown", block, true)
      window.removeEventListener("keyup", release)
      window.removeEventListener("blur", release)
      releaseKeys.current = null
    }
    window.addEventListener("keydown", block, true)
    window.addEventListener("keyup", release)
    window.addEventListener("blur", release)
    releaseKeys.current = release
  }

  return (
    <button
      type="button"
      className={s.hold}
      onPointerDown={(event) => {
        if (pressOnly || event.button !== 0) return
        pointerUsed.current = true
        event.currentTarget.setPointerCapture?.(event.pointerId)
        start()
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (pressOnly || (event.key !== " " && event.key !== "Enter")) return
        event.preventDefault()
        if (event.repeat) return
        guardKeys()
        start()
      }}
      onKeyUp={(event) => {
        if (pressOnly || (event.key !== " " && event.key !== "Enter")) return
        event.preventDefault()
        end()
      }}
      onBlur={end}
      onClick={() => {
        // 指やマウスで押したときの click は、押し続ける操作の一部なので数えない
        const byPointer = pointerUsed.current
        pointerUsed.current = false
        if (pressOnly || !byPointer) onSkip()
      }}
    >
      <span ref={ringRef} className={s.ring}>{icon}</span>
      <span>
        {label}
        <small aria-live="polite">{reminding ? LP_EYE_ACTIONS.keepHolding : hint}</small>
      </span>
    </button>
  )
}
