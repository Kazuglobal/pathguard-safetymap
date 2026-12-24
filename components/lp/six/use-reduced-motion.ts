"use client"

import { useSyncExternalStore } from "react"

const QUERY = "(prefers-reduced-motion: reduce)"

const subscribe = (onChange: () => void) => {
  const media = window.matchMedia?.(QUERY)
  media?.addEventListener?.("change", onChange)
  return () => media?.removeEventListener?.("change", onChange)
}

/** 動きを減らす設定か。サーバーと最初の描画では false(画面の食い違いを出さない) */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(QUERY).matches ?? false, () => false)
}
