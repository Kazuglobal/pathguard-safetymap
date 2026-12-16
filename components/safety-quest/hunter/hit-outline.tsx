"use client"

// タップと写真の手がかりは別のしるし。判定の枠を外側からふちどり、
// 枠が小さくても中の写真を隠さない。根拠が足りなければ注目点は描かない。
import { anchorOf, hitZoneOf } from "@/lib/hunter/hit-zone"
import { regionToContainerPct, type ContainRect, type Size } from "@/lib/hunter/image-geometry"
import type { HunterHazard, HunterPoint } from "@/lib/hunter/types"

import { tokens } from "./theme"

const TOUCH = "#0066bc"
const HINT = "#d24d09"

interface MarkProps {
  hazard: HunterHazard | null
  localized: boolean
  tone?: "accent" | "green"
}

export function HitOutline({
  hazard, tap, contain, box, localized, tone,
}: MarkProps & {
  tap?: HunterPoint | null
  contain: ContainRect | null
  box: Size | null
}) {
  if (!contain || !box || (!hazard && !tap)) return null
  const color = tone === "green" ? tokens.color.primaryStrong : HINT
  return (
    <>
      {hazard && (
        <div
          aria-hidden="true"
          data-hit-area=""
          className="pointer-events-none absolute z-[3]"
          style={{
            ...regionToContainerPct(hitZoneOf(hazard), contain, box),
            outline: `2px ${localized ? "solid" : "dashed"} ${color}`,
            boxShadow: "0 0 0 4px #fff",
            borderRadius: 3,
          }}
        />
      )}
      <div aria-hidden="true" className="pointer-events-none absolute z-[6]"
        style={{ left: contain.offsetX, top: contain.offsetY, width: contain.drawW, height: contain.drawH }}>
        <TapMarks touch={tap ?? undefined} focus={hazard && localized ? anchorOf(hazard) : undefined} tone={tone} />
      </div>
    </>
  )
}

/** 写真と同じ大きさの親要素で使う。こたえあわせで拡大しても線の太さは一定。 */
export function TapMarks({ touch, focus, tone, scale = 1 }: {
  touch?: HunterPoint
  focus?: HunterPoint
  tone?: MarkProps["tone"]
  scale?: number
}) {
  const px = (v: number) => `${v * 100}%`
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" fill="none"
      style={{ filter: "drop-shadow(0 1px 1px #102938)" }}>
      {touch && focus && (
        <line data-touch-to-hint="" x1={px(touch.x)} y1={px(touch.y)} x2={px(focus.x)} y2={px(focus.y)}
          stroke="white" strokeWidth={2 / scale} />
      )}
      {touch && (
        <>
          <circle cx={px(touch.x)} cy={px(touch.y)} r={9 / scale} stroke="white" strokeWidth={5 / scale} />
          <circle data-tap-point="" data-touch-pin="" cx={px(touch.x)} cy={px(touch.y)} r={9 / scale}
            stroke={TOUCH} strokeWidth={2.5 / scale} />
        </>
      )}
      {focus && (
        <circle data-photo-hint="" cx={px(focus.x)} cy={px(focus.y)} r={4.5 / scale}
          fill={tone === "green" ? tokens.color.primaryStrong : HINT} stroke="white" strokeWidth={2 / scale} />
      )}
    </svg>
  )
}

export function HitKey({ localized, tone, assisted, hasTouch = true }: Pick<MarkProps, "localized" | "tone"> & {
  assisted?: boolean
  hasTouch?: boolean
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px] font-black"
      style={{ color: tokens.color.ink }}>
      {hasTouch && (
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full border-[3px]" style={{ borderColor: TOUCH }} />
          おした ところ
        </span>
      )}
      <span className="inline-flex items-center gap-1.5">
        {localized ? (
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full"
            style={{ background: tone === "green" ? tokens.color.primaryStrong : HINT }} />
        ) : <span aria-hidden="true" className="h-3 w-4 rounded-sm border-2 border-dashed" />}
        {localized ? "みる ところ" : "この あたりを かくにん"}
      </span>
      {assisted && <span>すぐ そばだよ</span>}
    </div>
  )
}
