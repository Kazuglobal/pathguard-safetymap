"use client"

import { useRef, type PointerEvent } from "react"

/** 指がこれだけ横へ動いたら、ページを流しているのではなく、動かしているとみなす(px) */
const TOUCH_SLOP = 8

interface DragOptions {
  /** マウスでは、押さずに動かすだけでも反応する */
  hover?: boolean
}

/**
 * 写真やグラフの上を、横になぞる操作。touch-action: pan-y の要素で使う。
 * 指は、横に動いたときか、軽く押して離したときだけ反応する(縦に流してページを進めるときに、触れた場所へ飛ばないように)。
 */
export function useDrag(onDrag: (event: PointerEvent<HTMLDivElement>) => void, { hover = false }: DragOptions = {}) {
  const press = useRef<{ x: number; active: boolean } | null>(null)
  return {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (event.button > 0) return
      event.currentTarget.setPointerCapture?.(event.pointerId)
      const active = event.pointerType !== "touch"
      press.current = { x: event.clientX, active }
      if (active) onDrag(event)
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      // ボタンを離した知らせが届かなかったとき(右クリックのメニューなど)は、離したものとみなす
      if (event.pointerType === "mouse" && event.buttons === 0) press.current = null
      const from = press.current
      if (!from) {
        if (hover && event.pointerType === "mouse") onDrag(event)
        return
      }
      if (!from.active && Math.abs(event.clientX - from.x) < TOUCH_SLOP) return
      press.current = { ...from, active: true }
      onDrag(event)
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      if (press.current && !press.current.active) onDrag(event)
      press.current = null
    },
    onPointerCancel: () => { press.current = null },
  }
}
