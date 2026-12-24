"use client"

import { useRef } from "react"
import { LP_FEATURE_TOUR } from "@/lib/lp-content"
import { useNear } from "./use-near"

/** 約1分の機能ツアー。表紙の写真は、近づいてから読む(video の poster には、写真のような遅らせて読む指定がない) */
export function TourVideo() {
  const video = useRef<HTMLVideoElement>(null)
  const near = useNear(video)
  return (
    <video
      ref={video}
      src={LP_FEATURE_TOUR.src}
      poster={near ? "/images/lp/video-poster-v2.jpg" : undefined}
      controls
      playsInline
      preload="none"
      aria-label={`PathGuardianの機能ツアー動画(${LP_FEATURE_TOUR.headline})`}
    />
  )
}
