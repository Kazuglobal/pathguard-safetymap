"use client"

import { useEffect, useRef } from "react"
import { Camera, Compass, LocateFixed, RotateCcw, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatHeadingDisplay } from "@/lib/ar-display-utils"
import {
  DEFAULT_FOV, DEFAULT_MAX_DISTANCE, DISTANCE_MIN, DISTANCE_MAX, DISTANCE_STEP,
  FOV_MIN, FOV_MAX, FOV_STEP,
} from "@/lib/ar-constants"

interface ARSettingsPanelProps {
  maxDistance: number
  onMaxDistanceChange: (value: number) => void
  fov: number
  onFovChange: (value: number) => void
  isCameraActive: boolean
  locationPermission: boolean
  accuracy?: number
  heading: number | null
  canRetryHeading: boolean
  onRetryHeading: () => void
  onClose: () => void
}

function SettingRange({ label, value, unit, min, max, step, onChange }: {
  label: string; value: number; unit: string; min: number; max: number; step: number; onChange: (n: number) => void
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-sm font-bold">
        <span>{label}</span>
        <span className="rounded-lg bg-paper-deep px-2 py-1 tabular-nums text-forest-strong">{value}{unit}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(e.target.valueAsNumber)}
        aria-label={label} aria-valuetext={`${value}${unit}`} className="block h-11 w-full cursor-pointer accent-forest-strong" />
      <div className="-mt-2 flex justify-between text-xs text-ink-soft" aria-hidden="true">
        <span>{min}{unit}</span><span>{max}{unit}</span>
      </div>
    </div>
  )
}

export function ARSettingsPanel({
  maxDistance, onMaxDistanceChange, fov, onFovChange, isCameraActive, locationPermission, accuracy,
  heading, canRetryHeading, onRetryHeading, onClose,
}: ARSettingsPanelProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const panel = ref.current
    if (!panel) return
    if (panel.showModal) panel.showModal()
    else panel.open = true
    return () => panel.close?.()
  }, [])
  return (
    <dialog ref={ref} id="ar-settings-panel" aria-labelledby="ar-settings-heading"
      onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose() }}
      className="m-auto max-h-[90dvh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-3xl bg-paper-card p-0 text-ink shadow-2xl backdrop:bg-black/50">
      <div className="space-y-4 px-5 pb-5">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-paper-card pt-3">
          <h3 id="ar-settings-heading" className="text-lg font-bold">AR設定</h3>
          <Button variant="ghost" size="icon" aria-label="設定を閉じる" onClick={onClose} className="-mr-2 h-11 w-11 rounded-full">
            <X size={20} aria-hidden="true" />
          </Button>
        </div>
        <SettingRange label="表示距離" unit="m" value={maxDistance} onChange={onMaxDistanceChange}
          min={DISTANCE_MIN} max={DISTANCE_MAX} step={DISTANCE_STEP} />
        <SettingRange label="視野角" unit="°" value={fov} onChange={onFovChange}
          min={FOV_MIN} max={FOV_MAX} step={FOV_STEP} />
        <p className="text-xs leading-5 text-ink-soft">ピンが実際より中央に寄って見えるときは、視野角を小さくしてください。</p>
        <div className="rounded-2xl bg-paper-deep p-3 text-sm">
          <h4 className="mb-2 font-bold">センサーの状態</h4>
          <dl className="space-y-2">
            <div className="flex justify-between">
              <dt className="inline-flex items-center gap-2"><Camera size={16} aria-hidden="true" />カメラ</dt>
              <dd>{isCameraActive ? "使用中" : "未接続"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="inline-flex items-center gap-2"><LocateFixed size={16} aria-hidden="true" />位置情報</dt>
              <dd>{locationPermission && accuracy != null ? `精度 約${Math.ceil(accuracy)}m` : "未取得"}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="inline-flex items-center gap-2"><Compass size={16} aria-hidden="true" />方位</dt>
              <dd>{heading != null ? formatHeadingDisplay(heading) : "未取得"}</dd>
            </div>
          </dl>
          {heading == null && <p className="mt-2 text-xs leading-5 text-ink-soft">立ち止まって端末を起こしてください。方位が分かるまで左右の案内を休止します。</p>}
          {canRetryHeading && <Button variant="outline" className="mt-2 min-h-11 w-full" onClick={onRetryHeading}>方位を再取得</Button>}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" className="min-h-11 px-2" onClick={() => {
            onMaxDistanceChange(DEFAULT_MAX_DISTANCE)
            onFovChange(DEFAULT_FOV)
          }}>
            <RotateCcw size={15} aria-hidden="true" className="mr-1" />初期値に戻す
          </Button>
          <Button onClick={onClose} className="min-h-11 flex-1 rounded-full bg-forest-strong text-white">完了</Button>
        </div>
      </div>
    </dialog>
  )
}
