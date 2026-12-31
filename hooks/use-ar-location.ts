"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useToast } from "@/components/ui/use-toast"
import {
  type ARError,
  createARError,
  LOCATION_MAX_AGE_MS,
  LOCATION_FIRST_FIX_MAX_AGE_MS,
  LOCATION_FIRST_FIX_TIMEOUT_MS,
  LOCATION_STALE_MS,
  LOCATION_WATCHDOG_MS,
  LOCATION_TIMEOUT_MS,
} from "@/lib/ar-constants"

export interface UserLocation {
  lat: number
  lon: number
  accuracy?: number
  speed?: number | null
}

export interface UseARLocationReturn {
  userLocation: UserLocation | null
  locationPermission: boolean
  timedOut: boolean
  isStale: boolean
  error: ARError | null
  retry: () => void
}

export function useARLocation({ enabled = true }: { enabled?: boolean } = {}): UseARLocationReturn {
  const [userLocation, setUserLocation] = useState<UserLocation | null>(null)
  const [locationPermission, setLocationPermission] = useState(false)
  const [error, setError] = useState<ARError | null>(null)
  const [timedOut, setTimedOut] = useState(false)
  const [isStale, setIsStale] = useState(false)
  const disposeRef = useRef<(() => void) | null>(null)
  const { toast } = useToast()
  const toastRef = useRef(toast)
  toastRef.current = toast

  const stopWatch = useCallback(() => {
    disposeRef.current?.()
    disposeRef.current = null
    setUserLocation(null)
    setIsStale(false)
    setTimedOut(false)
    setLocationPermission(false)
    setError(null)
  }, [])

  const startWatch = useCallback(() => {
    stopWatch()
    if (!enabled || document.hidden) return
    const geo = navigator.geolocation
    if (!geo) {
      setError(createARError("location_unavailable"))
      return
    }

    // getCurrentPosition はキャンセルできない。監視ごとに有効期間を区切り、
    // 再試行・画面復帰後の新しい測位に古いコールバックが混ざらないようにする。
    let disposed = false
    let lastTimestamp = -Infinity
    let hasWatchFix = false
    let denied = false
    let staleTimer: ReturnType<typeof setTimeout> | undefined
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    const watchdog = setTimeout(() => setTimedOut(true), LOCATION_WATCHDOG_MS)

    const accept = (position: GeolocationPosition, coarse = false) => {
      if (disposed || (coarse && (hasWatchFix || denied))) return
      const { latitude: lat, longitude: lon, accuracy, speed } = position.coords
      const { timestamp } = position
      if (![lat, lon, accuracy, timestamp].every(Number.isFinite) || Math.abs(lat) > 90 ||
          Math.abs(lon) > 180 || accuracy < 0 || timestamp < lastTimestamp) return

      lastTimestamp = timestamp
      if (!coarse) hasWatchFix = true
      clearTimeout(watchdog)
      clearTimeout(staleTimer)
      clearTimeout(refreshTimer)
      setUserLocation({ lat, lon, accuracy, speed })
      setLocationPermission(true)
      setError(null)
      setTimedOut(false)

      const remaining = LOCATION_STALE_MS - Math.max(0, Date.now() - timestamp)
      setIsStale(remaining <= 0)
      if (remaining <= 0) return
      staleTimer = setTimeout(() => setIsStale(true), remaining)
      // 静止中に watchPosition が間引かれた場合だけ、期限の前に新しい測位を一度試みる。
      if (remaining > LOCATION_TIMEOUT_MS) {
        refreshTimer = setTimeout(() => {
          geo.getCurrentPosition(
            next => { if (!denied && next.timestamp > lastTimestamp) accept(next) },
            () => { /* 監視を継続し、更新できなければ期限切れを表示する */ },
            { enableHighAccuracy: true, maximumAge: 0, timeout: LOCATION_TIMEOUT_MS },
          )
        }, remaining - LOCATION_TIMEOUT_MS)
      }
    }

    const permissionDenied = () => {
      denied = true
      clearTimeout(watchdog)
      clearTimeout(staleTimer)
      clearTimeout(refreshTimer)
      setUserLocation(null)
      setLocationPermission(false)
      setError(createARError("location_denied"))
    }
    const watchId = geo.watchPosition(
      position => {
        if (disposed) return
        denied = false
        accept(position)
      },
      err => {
        if (disposed) return
        if (err.code === err.PERMISSION_DENIED) {
          permissionDenied()
        } else if (err.code === err.TIMEOUT) {
          // 監視はタイムアウト後も続く。現在の測位がまだ使える間は警告を繰り返さない。
          if (hasWatchFix) return
          setTimedOut(true)
          toastRef.current({
            title: "位置情報の取得に時間がかかっています",
            description: "GPS信号が弱い可能性があります",
            variant: "destructive",
          })
        } else {
          setError(createARError("location_unavailable"))
        }
      },
      { enableHighAccuracy: true, maximumAge: LOCATION_MAX_AGE_MS, timeout: LOCATION_TIMEOUT_MS },
    )

    // 最初の1点だけは粗い位置を先に受け取る。古いキャッシュを現在地とは扱わない。
    geo.getCurrentPosition(position => accept(position, true), () => {}, {
      enableHighAccuracy: false,
      maximumAge: LOCATION_FIRST_FIX_MAX_AGE_MS,
      timeout: LOCATION_FIRST_FIX_TIMEOUT_MS,
    })
    navigator.permissions?.query?.({ name: "geolocation" })
      .then(status => {
        if (!disposed && lastTimestamp === -Infinity && status.state === "denied") permissionDenied()
      })
      .catch(() => { /* 非対応なら監視の結果で判断する */ })

    disposeRef.current = () => {
      disposed = true
      clearTimeout(watchdog)
      clearTimeout(staleTimer)
      clearTimeout(refreshTimer)
      geo.clearWatch(watchId)
    }
  }, [enabled, stopWatch])

  useEffect(() => {
    if (!enabled) return
    const handleVisibility = () => document.hidden ? stopWatch() : startWatch()
    startWatch()
    document.addEventListener("visibilitychange", handleVisibility)
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility)
      stopWatch()
    }
  }, [enabled, startWatch, stopWatch])

  return { userLocation, locationPermission, timedOut, isStale, error, retry: startWatch }
}
