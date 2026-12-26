"use client"

import { useLayoutEffect, useRef, type RefObject } from "react"
import { drawHazardOverlay } from "@/lib/ar-canvas-renderer"
import type { ARHazardData } from "@/lib/ar-utils"
import { useARVideoView } from "./ar-accident-markers"

/** 背景は共通の video のまま、位置・方位・画角が変わったときだけ透明な面にピンを描く。 */
export function ARReportOverlay({ videoRef, fov, maxDistance, hazards, accuracy }: {
  videoRef: RefObject<HTMLVideoElement | null>
  fov: number
  maxDistance: number
  hazards: ARHazardData[]
  accuracy: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const view = useARVideoView(videoRef, fov, true)

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !view.measured) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const scale = Math.min(2, window.devicePixelRatio || 1)
    const { width, height, horizontalFovDeg } = view
    if (canvas.width !== Math.round(width * scale)) canvas.width = Math.round(width * scale)
    if (canvas.height !== Math.round(height * scale)) canvas.height = Math.round(height * scale)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, width, height)
    drawHazardOverlay(ctx, hazards.filter(item => item.distance > accuracy), width, height, horizontalFovDeg, maxDistance)
  }, [hazards, view, maxDistance, accuracy])

  return view.measured ? <canvas ref={canvasRef} className="ar-camera-plane pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" /> : null
}
