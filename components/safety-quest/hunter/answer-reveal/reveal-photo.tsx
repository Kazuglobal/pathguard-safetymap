"use client"

import { useMemo, useRef, useState, type MouseEvent } from "react"
import { useReducedMotion } from "framer-motion"
import { Eye, ScanSearch, CheckCircle2 } from "lucide-react"

import { containRect, type Size } from "@/lib/hunter/image-geometry"
import { photoAspectRatio } from "@/lib/hunter/photo-aspect"
import { focusTransform, type RevealItem } from "@/lib/hunter/reveal"
import { tapHitsZone, tapWithinRegion } from "@/lib/hunter/spatial-hit"
import type { HunterPoint, HunterRegion } from "@/lib/hunter/types"

import { RubyText } from "../ruby-text"
import { PhotoFrame, tokens } from "../theme"
import { useContainerBox } from "../use-container-box"
import { markerPositions } from "./marker-positions"
import { RevealKey, RevealPoints } from "./reveal-points"
import { STATUS_STYLE } from "./reveal-status"

const C = tokens.color
const ZOOM_TRANSITION = "transform 380ms cubic-bezier(.22,1,.36,1)"

function pct(region: HunterRegion) {
  return {
    left: `${region.x * 100}%`,
    top: `${region.y * 100}%`,
    width: `${region.w * 100}%`,
    height: `${region.h * 100}%`,
  }
}

// 採点とは別の、端末内だけで行う任意の振り返り。写真・タップともに保存・送信しない。
export type Recall = { id: string; result: "looking" | "found"; pin?: HunterPoint }

export function RevealPhoto({
  imageUrl,
  items,
  selected,
  onSelect,
  attempt,
  setAttempt,
}: {
  imageUrl: string
  items: readonly RevealItem[]
  selected: number | null
  onSelect: (index: number) => void
  attempt: Recall | null
  setAttempt: (attempt: Recall | null) => void
}) {
  const reduce = useReducedMotion()
  const frameRef = useRef<HTMLDivElement>(null)
  const controlRef = useRef<HTMLButtonElement>(null)
  const box = useContainerBox(frameRef)
  const [natural, setNatural] = useState<Size | null>(null)
  const [failed, setFailed] = useState(false)
  const current = selected === null ? null : items[selected] ?? null
  const recall = current && attempt?.id === current.id ? attempt : null
  const looking = recall?.result === "looking"
  const pin = recall?.result === "found" ? recall.pin : current?.touch
  const zoom = focusTransform(looking ? null : current?.region ?? null)
  const contain = useMemo(() => (natural && box ? containRect(natural, box) : null), [natural, box])
  const positions = useMemo(
    () => contain && !current && !failed
      ? markerPositions(items.map((item) => item.anchor), { w: contain.drawW, h: contain.drawH })
      : null,
    [items, contain, current, failed],
  )
  const layerStyle = contain && contain.drawW > 0
    ? { left: contain.offsetX, top: contain.offsetY, width: contain.drawW, height: contain.drawH }
    : { left: 0, top: 0, width: "100%", height: "100%" }

  function checkPoint(event: MouseEvent<HTMLButtonElement>) {
    if (!current || !looking) return
    // 写真そのものと同じ矩形の上で判定。余白・CSS のズームは座標に含めない。
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
    if (!width || !height) return
    const pin = { x: (event.clientX - left) / width, y: (event.clientY - top) / height }
    if (pin.x < 0 || pin.x > 1 || pin.y < 0 || pin.y > 1) return
    const hit = current.severity
      ? tapHitsZone({ ...pin, photoAspect: width / height, ...((event.nativeEvent as PointerEvent).pointerType !== "touch" ? { precise: true as const } : {}) }, current.region)
      : tapWithinRegion(pin, current.region)
    if (hit) {
      setAttempt({ id: current.id, result: "found", pin })
      controlRef.current?.focus({ preventScroll: true })
    } else {
      setAttempt({ id: current.id, result: "looking", pin })
    }
  }

  const markers = items.map((item, i) => {
    const style = STATUS_STYLE[item.status]
    const position = positions?.[i]
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelect(i)}
        aria-label={`${item.number}ばん ${item.title}（${style.label}）`}
        aria-pressed={selected === i}
        className={`grid h-11 w-11 shrink-0 touch-manipulation place-items-center rounded-full ${tokens.cls.focus}`}
        style={position ? {
          position: "absolute", left: `${position.x * 100}%`, top: `${position.y * 100}%`,
          transform: "translate(-50%, -50%)",
        } : undefined}
      >
        <span
          className="grid h-8 w-8 place-items-center rounded-full text-[16px] font-black"
          style={{
            background: style.bg, color: style.fg, border: `2px solid ${style.border}`,
            boxShadow: selected === i ? `0 0 0 3px ${C.sun}, 0 0 0 5px ${C.night}` : "0 1px 5px #132d2cb3",
          }}
        >
          {item.number}
        </span>
      </button>
    )
  })

  return (
    <div>
      <PhotoFrame tape={false} className="pb-2">
        <div
          ref={frameRef}
          aria-label="こたえあわせの しゃしん"
          role="group"
          style={{
            position: "relative",
            width: "100%",
            aspectRatio: photoAspectRatio(natural),
            maxHeight: failed ? 92 : "min(46dvh, 440px)",
            overflow: "hidden",
            background: C.night,
          }}
        >
          {failed ? (
            <p role="status" className="grid h-full place-items-center px-4 text-sm font-bold text-white">
              しゃしんを よみこめなかったよ。ばんごうから おはなしを みてね。
            </p>
          ) : (
            <div style={{ position: "absolute", overflow: "hidden", ...layerStyle }}>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  transformOrigin: "0 0",
                  transform: `translate(${zoom.tx * 100}%, ${zoom.ty * 100}%) scale(${zoom.scale})`,
                  // 練習を始めるときはすぐ実寸に戻し、ズーム途中のタップずれを防ぐ。
                  transition: reduce || looking ? "none" : ZOOM_TRANSITION,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt="つうがくろの しゃしん"
                  draggable={false}
                  onError={() => { setFailed(true); setAttempt(null) }}
                  onLoad={(e) => {
                    const img = e.currentTarget
                    if (img.naturalWidth > 0 && img.naturalHeight > 0) setNatural({ w: img.naturalWidth, h: img.naturalHeight })
                  }}
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", pointerEvents: "none" }}
                />

                {!looking && items.map((item) => {
                  if (current && current.id !== item.id) return null
                  const line = STATUS_STYLE[item.status].line
                  return (
                    <div
                      key={item.id}
                      aria-hidden="true"
                      style={{
                        position: "absolute", ...pct(item.region),
                        borderRadius: 8 / zoom.scale,
                        border: `${(current ? 3 : 2) / zoom.scale}px ${item.status === "missed" || item.localized === false ? "dashed" : "solid"} ${line}`,
                        boxShadow: current ? "0 0 0 9999px rgba(12,31,28,.49)" : "0 0 0 1px #102c2a88",
                        pointerEvents: "none",
                      }}
                    />
                  )
                })}
                {current?.where && !looking && (
                  <RevealPoints item={current} pin={pin} scale={zoom.scale} />
                )}
              </div>

              {positions && (
                <>
                  <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
                    {positions.map((p, i) => {
                      if (items[i].localized === false) return null
                      const a = items[i].anchor
                      return (
                        <g key={items[i].id} style={{ filter: "drop-shadow(0 1px 1px #132d2c)" }}>
                          <line x1={`${p.x * 100}%`} y1={`${p.y * 100}%`} x2={`${a.x * 100}%`} y2={`${a.y * 100}%`} stroke="white" strokeWidth={2} />
                          <circle cx={`${a.x * 100}%`} cy={`${a.y * 100}%`} r={3.5} stroke="white" strokeWidth={2} fill={STATUS_STYLE[items[i].status].line} />
                        </g>
                      )
                    })}
                  </svg>
                  {markers}
                </>
              )}
              {looking && (
                <button
                  type="button"
                  aria-label="おもいだした ばしょを タップ"
                  className="absolute inset-0 h-full w-full cursor-crosshair touch-manipulation focus-visible:outline focus-visible:-outline-offset-4 focus-visible:outline-white"
                  onClick={(event) => {
                    // キーボード等、位置を指定できないときは答えを見直せる。
                    if (event.detail === 0 && !event.clientX && !event.clientY) {
                      setAttempt(null)
                      controlRef.current?.focus({ preventScroll: true })
                    } else checkPoint(event)
                  }}
                >
                  {recall?.pin && (
                    <span aria-hidden="true" className="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white"
                      style={{ left: `${recall.pin.x * 100}%`, top: `${recall.pin.y * 100}%`, boxShadow: "0 0 0 2px #133f35" }} />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </PhotoFrame>
      {current?.where && !looking && !failed && natural && contain && <RevealKey item={current} pin={pin} />}
      {!positions && !looking && (!current || failed || !natural || !contain) && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-1">{markers}</div>
      )}
      {current && !failed && natural && contain && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
          {!looking && markers}
          <div role="status" className="self-center text-center text-sm font-black empty:hidden" style={{ color: C.night }}>
            {looking ? (
              <>
                <RubyText text={`「${current.title}」は どこ？ しゃしんを タップ！`} />
                {recall?.pin && <p>しるしは べつの ところだよ。もういちど！</p>}
              </>
            ) : recall?.result === "found" ? (
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />おもいだせたね！
              </span>
            ) : null}
          </div>
          <button
            type="button"
            ref={controlRef}
            onClick={() => setAttempt(looking ? null : { id: current.id, result: "looking" })}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-black ${tokens.cls.focus}`}
            style={{ color: C.primaryStrong, background: C.primarySoft, border: "1px solid #a1cebd" }}
          >
            {looking ? <Eye aria-hidden="true" size={18} /> : <ScanSearch aria-hidden="true" size={18} />}
            {looking ? "しるしを もどす" : "しるしを かくして さがす"}
          </button>
        </div>
      )}
    </div>
  )
}
