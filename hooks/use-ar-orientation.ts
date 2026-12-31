"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useToast } from "@/components/ui/use-toast"
import { createARError, ORIENTATION_THROTTLE_MS, type ARError } from "@/lib/ar-constants"
import { getARCameraHeading, hasCompassSource, smoothARHeading } from "@/lib/ar-heading"
import { isTiltFresh, isValidTilt, type DeviceTilt } from "@/lib/ar-water-geometry"

export interface UseAROrientationReturn {
  /** null は方位未取得。北の 0° と区別する。 */
  userHeading: number | null
  orientationPermission: boolean
  needsPermission: boolean
  tiltRef: React.RefObject<DeviceTilt | null>
  tiltReady: boolean
  error: ARError | null
  retry: () => void
}

// 静止時にイベントが間引かれる端末を考慮し、方位は水面の傾きより長く保持する。
const HEADING_STALE_MS = 3000
const SENSOR_CHECK_INTERVAL_MS = 250

function currentScreenAngle(): number {
  const angle = window.screen?.orientation?.angle
  if (typeof angle === "number") return angle
  const legacy = (window as Window & { orientation?: number }).orientation
  return typeof legacy === "number" ? legacy : 0
}

export function useAROrientation({ enabled = true }: { enabled?: boolean } = {}): UseAROrientationReturn {
  const [userHeading, setUserHeading] = useState<number | null>(null)
  const [orientationPermission, setOrientationPermission] = useState(false)
  const [needsPermission, setNeedsPermission] = useState(false)
  const [error, setError] = useState<ARError | null>(null)
  const tiltRef = useRef<DeviceTilt | null>(null)
  const [tiltReady, setTiltReady] = useState(false)
  const disposeRef = useRef<(() => void) | null>(null)
  const permissionGranted = useRef(false)
  const { toast } = useToast()
  const toastRef = useRef(toast)
  toastRef.current = toast

  const stop = useCallback(() => {
    disposeRef.current?.()
    disposeRef.current = null
    tiltRef.current = null
    setTiltReady(false)
    setUserHeading(null)
    setOrientationPermission(false)
    setNeedsPermission(false)
  }, [])

  const start = useCallback((fromButton = false) => {
    stop()
    if (!enabled || document.hidden) return
    setError(null)

    const sensor = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: (absolute?: boolean) => Promise<PermissionState>
    }
    if (!sensor) {
      toastRef.current({
        title: "方向検出が利用できません",
        description: "カメラ上のピンを隠し、近くの情報を距離順に表示します。",
      })
      return
    }

    let disposed = false
    let checkTimer: ReturnType<typeof setInterval> | undefined
    let pending: ReturnType<typeof setTimeout> | undefined
    let lastReading = 0
    let lastUpdate = -Infinity
    let filtered: number | null = null

    const publish = () => {
      pending = undefined
      lastUpdate = performance.now()
      setUserHeading(filtered)
    }
    const clearHeading = () => {
      clearTimeout(pending)
      pending = undefined
      lastUpdate = -Infinity
      filtered = null
      setUserHeading(null)
    }
    const updateTilt = (tilt: DeviceTilt | null) => {
      if (Boolean(tiltRef.current) !== Boolean(tilt)) setTiltReady(Boolean(tilt))
      tiltRef.current = tilt
    }

    const listen: EventListener = (raw) => {
      const event = raw as DeviceOrientationEvent
      const timestamp = performance.now()
      const tilt = { beta: event.beta, gamma: event.gamma, screenAngle: currentScreenAngle(), timestamp }
      // 方位のない相対センサーでも水面表示用の傾きは使える。
      if (isValidTilt(tilt)) updateTilt(tilt)
      else if (event.type === "deviceorientation") updateTilt(null)

      // Android では相対角と絶対角が別々に届く。相対角で方位やその有効期限を更新しない。
      if (!hasCompassSource(event)) return
      const heading = getARCameraHeading(event)
      if (heading === null) {
        clearHeading()
        return
      }
      filtered = smoothARHeading(timestamp - lastReading >= HEADING_STALE_MS ? null : filtered, heading)
      lastReading = timestamp
      // 更新間隔内に止まったときも、最後の値を取りこぼさない。
      if (pending !== undefined) return
      const wait = ORIENTATION_THROTTLE_MS - (timestamp - lastUpdate)
      if (wait <= 0) publish()
      else pending = setTimeout(publish, wait)
    }

    disposeRef.current = () => {
      disposed = true
      clearTimeout(pending)
      clearInterval(checkTimer)
      window.removeEventListener("deviceorientation", listen)
      window.removeEventListener("deviceorientationabsolute", listen)
    }
    const subscribe = () => {
      if (disposed) return
      window.addEventListener("deviceorientation", listen)
      window.addEventListener("deviceorientationabsolute", listen)
      setOrientationPermission(true)
      checkTimer = setInterval(() => {
        const now = performance.now()
        if (tiltRef.current && !isTiltFresh(tiltRef.current, now)) updateTilt(null)
        if (filtered !== null && now - lastReading >= HEADING_STALE_MS) clearHeading()
      }, SENSOR_CHECK_INTERVAL_MS)
    }

    if (!sensor.requestPermission || permissionGranted.current) {
      subscribe()
      return
    }
    // iOS でタップから時間が経った場合は拒否扱いにせず、画面のボタンから再開できるようにする。
    if (!fromButton && !navigator.userActivation?.isActive) {
      setNeedsPermission(true)
      return
    }
    const request = async () => {
      try {
        const response = await sensor.requestPermission(true)
        if (disposed) return
        if (response === "granted") {
          permissionGranted.current = true
          subscribe()
          return
        }
        setError(createARError("orientation_denied"))
      } catch {
        if (!disposed) setNeedsPermission(true)
      }
    }
    void request()
  }, [enabled, stop])

  useEffect(() => {
    if (!enabled) return
    const handleVisibility = () => document.hidden ? stop() : start()
    start()
    document.addEventListener("visibilitychange", handleVisibility)
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility)
      stop()
    }
  }, [enabled, start, stop])

  const retry = useCallback(() => start(true), [start])
  return { userHeading, orientationPermission, needsPermission, tiltRef, tiltReady, error, retry }
}
