"use client"

// ルペの観察レンズ。画面に出ているマスク済み写真だけを使う。
// 元の画像データには触れず、署名付きURLも再取得しない。読み出し・保存はしない。
import { useLayoutEffect, useRef, type RefObject } from "react"

import type { ContainRect, RelPoint, Size } from "@/lib/hunter/image-geometry"

import { tokens } from "./theme"

const ZOOM = 3
const C = tokens.color

export function ObservationLens({
  source,
  aim,
  contain,
  box,
}: {
  source: RefObject<HTMLImageElement | null>
  aim: RelPoint
  contain: ContainRect
  box: Size
}) {
  const lens = useRef<HTMLCanvasElement>(null)
  // 指・対象と重ならない側の隅に固定。白枠を含めても写真からはみ出さない。
  const diameter = Math.max(1, Math.min(146, Math.floor(box.w * 0.39), Math.floor(box.h * 0.64)))
  const left = contain.offsetX + aim.x * contain.drawW
  const top = contain.offsetY + aim.y * contain.drawH

  useLayoutEffect(() => {
    const photo = source.current
    const target = lens.current
    if (!photo || !target || !photo.naturalWidth || !photo.naturalHeight) return
    const ctx = target.getContext("2d")
    if (!ctx) return
    const edge = Math.round(diameter * Math.min(3, window.devicePixelRatio || 1))
    if (target.width !== edge || target.height !== edge) {
      target.width = edge
      target.height = edge
    }
    // 端は写真の外まで背景色で塗る。対象を勝手に中心側へずらすと、しらべた座標とずれる。
    const cropW = (diameter / (contain.drawW * ZOOM)) * photo.naturalWidth
    const cropH = (diameter / (contain.drawH * ZOOM)) * photo.naturalHeight
    ctx.fillStyle = C.night
    ctx.fillRect(0, 0, edge, edge)
    ctx.drawImage(
      photo, aim.x * photo.naturalWidth - cropW / 2, aim.y * photo.naturalHeight - cropH / 2,
      cropW, cropH, 0, 0, edge, edge,
    )
  }, [aim, contain, diameter, source])

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[8]">
      <span
        className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white"
        style={{
          left, top, width: diameter / ZOOM, height: diameter / ZOOM,
          boxShadow: `0 0 0 2px ${C.night}, 0 0 0 700px rgba(14,37,34,.23)`,
        }}
      >
        <Crosshair />
      </span>
      <div
        className="absolute overflow-hidden rounded-full"
        style={{
          top: 12, [left < box.w / 2 ? "right" : "left"]: 12, width: diameter, height: diameter,
          background: C.night, boxShadow: `0 0 0 3px #fff, 0 0 0 7px ${C.night}, 0 8px 20px 3px #0005`,
        }}
      >
        <canvas ref={lens} className="block h-full w-full" />
        <Crosshair />
        <span className="absolute inset-x-0 bottom-0 text-center text-xs font-black text-white" style={{ background: C.night }}>
          ×{ZOOM}
        </span>
      </div>
    </div>
  )
}

function Crosshair() {
  return (
    <svg
      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
      width="30" height="30" viewBox="0 0 30 30" fill="none" strokeLinecap="round"
    >
      <path d="M15 2v6m0 14v6M2 15h6m14 0h6" stroke={C.night} strokeWidth="5" />
      <path d="M15 2v6m0 14v6M2 15h6m14 0h6" stroke={C.sun} strokeWidth="2.5" />
    </svg>
  )
}
