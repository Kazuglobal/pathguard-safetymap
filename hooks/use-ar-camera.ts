"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import {
  type ARError,
  createARError,
  CAMERA_IDEAL_WIDTH,
  CAMERA_IDEAL_HEIGHT,
  FOV_MIN,
  FOV_MAX,
} from "@/lib/ar-constants"

export interface UseARCameraReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>
  isCameraActive: boolean
  isLoading: boolean
  loadingStep: string
  estimatedFov: number | null
  cameraPermission: boolean
  error: ARError | null
  stopCamera: () => void
  retry: () => void
}

interface UseARCameraInput {
  enabled?: boolean
}

export function useARCamera({ enabled = true }: UseARCameraInput = {}): UseARCameraReturn {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const requestId = useRef(0)
  const [isCameraActive, setIsCameraActive] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [loadingStep, setLoadingStep] = useState<string>("カメラを初期化しています...")
  const [estimatedFov, setEstimatedFov] = useState<number | null>(null)
  const [cameraPermission, setCameraPermission] = useState(false)
  const [error, setError] = useState<ARError | null>(null)

  const stopCamera = useCallback(() => {
    // 許可ダイアログを開いたまま閉じた場合も、遅れて返った映像は使わない。
    requestId.current++
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) videoRef.current.srcObject = null
    setIsCameraActive(false)
  }, [])

  const initCamera = useCallback(async () => {
    if (document.hidden) return
    stopCamera()
    const id = requestId.current
    setIsLoading(true)
    setError(null)
    setLoadingStep("カメラを初期化しています...")

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError(createARError("camera_unavailable"))
      setIsLoading(false)
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: CAMERA_IDEAL_WIDTH },
          height: { ideal: CAMERA_IDEAL_HEIGHT },
        },
      })

      if (id !== requestId.current || !videoRef.current || document.hidden) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      // 再生準備中に例外が発生しても、このストリームを確実に停止する。
      try {
        videoRef.current.srcObject = stream
      } catch (error) {
        stream.getTracks().forEach(track => track.stop())
        throw error
      }
      streamRef.current = stream
      setIsCameraActive(true)
      setCameraPermission(true)

      try {
        const track = stream.getVideoTracks()[0]
        const settings = track?.getSettings?.() as MediaTrackSettings & { fieldOfView?: number }
        const capabilities = track?.getCapabilities?.() as MediaTrackCapabilities & {
          fieldOfView?: { min: number; max: number }
        }
        const range = capabilities?.fieldOfView
        // 可変範囲の中点は実際の画角とは限らない。現在値か固定値が分かる場合だけ使う。
        const fov = settings?.fieldOfView ?? (range && range.min === range.max ? range.min : null)
        if (Number.isFinite(fov) && fov >= FOV_MIN && fov <= FOV_MAX) setEstimatedFov(fov)
      } catch {
        // 視野角が不明なら設定中の値を維持する。
      }
    } catch (err) {
      if (id !== requestId.current) return
      const cameraErr = err as Error & { name?: string }

      const denied = cameraErr?.name === "NotAllowedError" || cameraErr?.name === "PermissionDeniedError"
      setError(createARError(denied ? "camera_denied" : "camera_unavailable"))
      setCameraPermission(false)
      setIsCameraActive(false)
    } finally {
      if (id === requestId.current) setIsLoading(false)
    }
  }, [stopCamera])

  const retry = useCallback(() => {
    if (!enabled) return
    initCamera()
  }, [enabled, initCamera])

  useEffect(() => {
    if (!enabled) {
      stopCamera()
      setIsLoading(false)
      return
    }

    initCamera()

    return () => {
      stopCamera()
    }
  }, [enabled, initCamera, stopCamera])

  useEffect(() => {
    if (!enabled) return

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stopCamera()
      } else {
        initCamera()
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [enabled, initCamera, stopCamera])

  return {
    videoRef,
    isCameraActive,
    isLoading,
    loadingStep,
    estimatedFov,
    cameraPermission,
    error,
    stopCamera,
    retry,
  }
}
