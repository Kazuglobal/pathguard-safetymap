"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import type { DangerReport, UserRoute } from "@/lib/types"
import {
  findDangersNearRoute,
  sortDangersByRoutePosition,
} from "@/lib/geo/route-danger-finder"
import { fetchPublicReports } from "@/lib/reports-fetch-cache"
import { withLocalRouteGeometry } from "@/lib/route-local-geometry"
import { isUsableRouteLine } from "@/lib/coordinates"

/**
 * 道すじが無いときの知らせ。サーバーには両端を削った線しか無く、短い通学路と「粗く保存」の道すじは保存しない。
 * 元の線は作った端末にだけある(lib/route-local-geometry.ts)
 */
export const ROUTE_LINE_UNAVAILABLE_MESSAGE = "この端末には通学路の道すじがありません"
const NO_DANGERS: DangerReport[] = []

export interface UseRouteDangersResult {
  dangers: DangerReport[]
  isLoading: boolean
  error: string | null
  refetch: () => void
}

/**
 * Hook to fetch and filter danger reports near a specific route.
 *
 * The public reports request (/api/reports?limit=2000) goes through lib/reports-fetch-cache,
 * so it is shared with useRouteDangerCounts and other mounted callers instead of being
 * downloaded twice. refetch() skips that cache and always asks the server again.
 *
 * @param routeId - The ID of the route to find dangers for
 * @param bufferMeters - The buffer distance in meters (default: 100)
 * @returns Object containing dangers, loading state, error, and refetch function
 */
export function useRouteDangers(
  routeId: string,
  bufferMeters: number = 100
): UseRouteDangersResult {
  const [result, setResult] = useState<{
    key: string
    dangers: DangerReport[]
    error: string | null
  } | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const forceReloadRef = useRef(false)
  const key = JSON.stringify([routeId, bufferMeters, refreshKey])

  const refetch = useCallback(() => {
    forceReloadRef.current = true
    setRefreshKey((k) => k + 1)
  }, [])

  useEffect(() => {
    if (!routeId) {
      setResult(null)
      return
    }
    const request = new AbortController()
    const force = forceReloadRef.current
    forceReloadRef.current = false

    async function load() {
      const response = await fetch(`/api/routes/${encodeURIComponent(routeId)}`, {
        credentials: "same-origin", signal: request.signal,
      })
      if (!response.ok) throw new Error(response.status === 404 ? "ルートが見つかりません" : "ルートの取得に失敗しました")
      const { route } = await response.json() as { route?: UserRoute }
      if (!route || route.id !== routeId) throw new Error("ルートが見つかりません")
      // 作った端末では、両端を省略する前の線で確認する。
      const local = route.user_id ? withLocalRouteGeometry(route.user_id, route) : route
      const line = local.route_geometry
      if (!isUsableRouteLine(line)) throw new Error(ROUTE_LINE_UNAVAILABLE_MESSAGE)
      if (request.signal.aborted) return

      // 共有リクエストそのものは止めない。前の通学路の応答は破棄する。
      const payload = await fetchPublicReports<DangerReport>({ force }).catch(() => null)
      if (request.signal.aborted) return
      const reports = payload?.reports
      if (!Array.isArray(reports)) throw new Error("危険箇所の取得に失敗しました")
      const nearby = findDangersNearRoute<DangerReport>(line, reports, bufferMeters)
      setResult({ key, dangers: sortDangersByRoutePosition(line, nearby), error: null })
    }

    void load().catch((error: unknown) => {
      if (request.signal.aborted) return
      setResult({ key, dangers: [], error: error instanceof Error ? error.message : "危険箇所の取得に失敗しました" })
    })
    return () => request.abort()
  }, [key, routeId, bufferMeters])

  // 切り替えた最初の描画にも、直前のルートの件数や「0件」を出さない。
  const current = result?.key === key ? result : null
  return {
    dangers: current?.dangers ?? NO_DANGERS,
    isLoading: Boolean(routeId) && !current,
    error: current?.error ?? null,
    refetch,
  }
}
