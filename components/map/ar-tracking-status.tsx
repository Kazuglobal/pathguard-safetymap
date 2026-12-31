"use client"

import { Compass, LocateFixed, RefreshCw } from "lucide-react"
import type { UserLocation } from "@/hooks/use-ar-location"
import { formatHeadingDisplay } from "@/lib/ar-display-utils"
import { ARSafetySuppressionNotice } from "./ar-safety-suppression-notice"

interface ARTrackingStatusProps {
  location: UserLocation | null
  heading: number | null
  isLocationAccuracyLow: boolean
  isMovingTooFast: boolean
  needsPermission: boolean
  denied: boolean
  onRetryHeading: () => void
  onRetryLocation: () => void
  route?: { routeName: string; childName: string | null }
  manual: boolean
}

export function ARTrackingStatus({
  location, heading, isLocationAccuracyLow, isMovingTooFast, needsPermission,
  denied, onRetryHeading, onRetryLocation, route, manual,
}: ARTrackingStatusProps) {
  const request = !manual && (needsPermission || denied) && !isMovingTooFast
  const update = isLocationAccuracyLow && !isMovingTooFast
  return (
    <div className="ar-tracking" aria-label="ARの測定状況" role="group">
      <div className="ar-tracking-row">
        {manual ? <span>位置情報なし: 手動確認中</span> : <>
          <span className="inline-flex items-center gap-1.5">
            <Compass size={16} aria-hidden="true" />
            {heading != null ? formatHeadingDisplay(heading) : denied ? "方位の許可なし" : "方位未取得"}
          </span>
          {location?.accuracy != null && (
            <span className={`inline-flex items-center gap-1.5 border-l border-white/30 pl-3 ${isLocationAccuracyLow ? "text-amber-200" : ""}`}>
              <LocateFixed size={15} aria-hidden="true" />
              位置精度 約{Math.ceil(location.accuracy)}m
            </span>
          )}
        </>}
      </div>
      {route && (
        <div className="ar-tracking-route" aria-label="選択中の通学路">
          <span className="truncate">{route.routeName}</span>
          {route.childName && <span className="truncate text-amber-100">{route.childName}</span>}
        </div>
      )}
      <ARSafetySuppressionNotice isLocationAccuracyLow={isLocationAccuracyLow}
        isMovingTooFast={isMovingTooFast} showWalkPrompt={!route} className="mt-1" />
      {update ? (
        <button type="button" onClick={onRetryLocation}>
          <RefreshCw size={15} aria-hidden="true" />位置を更新
        </button>
      ) : request ? (
        <button type="button" onClick={onRetryHeading}>
          <Compass size={16} aria-hidden="true" />{denied ? "方位を再取得" : "方位を有効にする"}
        </button>
      ) : !manual && heading == null && !isMovingTooFast && (
        <p className="mt-1 font-normal text-white/90">ピンを隠して距離順に表示中</p>
      )}
    </div>
  )
}
