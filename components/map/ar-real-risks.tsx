'use client'

import { useEffect, useMemo, useState } from 'react'
import { ImageIcon, Droplets, Waves, RotateCw, ChevronDown, ChevronUp, ArrowUp, MapPin } from 'lucide-react'
import { useARRiskData } from '@/hooks/use-ar-risk-data'
import { locateARAccidents, accidentFilterLabel, compassLabel, relativeDirectionLabel, type ARAccidentAround, type ARPoint } from '@/lib/ar-risk-data'
import { hazardDepthLabel, hazardStatusLabel, HAZARD_OUTSIDE_NOTICE } from '@/lib/hazard-point'
import type { AccidentHeatmapFilters } from '@/lib/traffic-accident-heatmap'
import type { HazardType } from '@/lib/types'
import type { StreetViewTarget } from '@/lib/street-view'
import type { DeviceTilt } from '@/lib/ar-water-geometry'
import { AccidentFacts } from './accident-facts'
import { ARAccidentMarkers, ARAccidentRadar, useARVideoView } from './ar-accident-markers'
import { ARInundationOverlay } from './ar-inundation-overlay'
import './ar-risk.css'

export function ARRealRisks({ enabled, point, heading, orientation, distance, fov, filters, suppressed, onStreetView, onLearningChange,
  videoRef, tiltRef, tiltReady = false }: {
  enabled: boolean; point: ARPoint | null; heading: number; orientation: boolean; distance: number; fov: number
  filters: AccidentHeatmapFilters; suppressed: boolean; onStreetView: (target: StreetViewTarget) => void
  onLearningChange?: (open: boolean) => void
  /** カメラ映像と端末の傾き。現地ARで水面を重ねるときだけ渡す。 */
  videoRef?: React.RefObject<HTMLVideoElement | null>
  tiltRef?: React.RefObject<DeviceTilt | null>
  tiltReady?: boolean
}) {
  const data = useARRiskData({ enabled, point, distance, filters })
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [hazard, setHazard] = useState<HazardType | null>(null)
  // 浸水学習のシートと同じく、詳細をたたんでカメラを広く見せる。
  // 条件・選んだ事故・景色を見る操作・浸水の状態は、たたんでも隠さない。
  const [expanded, setExpanded] = useState(true)
  // 画角の外の事故も捨てない。画面上のピンは inView だけ、パネル・一覧・端の案内は全件から出す。
  // 画面内の判定と横位置は、object-cover で切り抜かれたあとに実際に映っている画角で行う。
  const canProject = orientation && !suppressed
  const view = useARVideoView(videoRef, fov, enabled && canProject)
  const viewFov = view.horizontalFovDeg
  const accidents = useMemo(() => point ? locateARAccidents(data.accidents?.features ?? [], point, heading, distance, canProject, viewFov) : [],
    [point, data.accidents, heading, distance, canProject, viewFov])
  // 現在地の誤差範囲内では、わずかな測位の変化で左右や前後が逆転する。記録は一覧に残す。
  const accuracy = point?.accuracy ?? 0
  const markers = useMemo(() => accidents.filter(item => item.distance > accuracy), [accidents, accuracy])
  // 選んだ記録は、カメラの向きが変わっても保持する。位置・条件が変わって表示距離外になったら外す。
  const pinned = accidents.find(item => item.feature.properties.id === selectedId)
  const selected = pinned ?? (accidents[0]?.distance <= accuracy ? accidents[0] : markers.find(item => item.inView)) ?? accidents[0]
  const openScene = () => { if (selected) {
    setSelectedId(selected.feature.properties.id)
    onStreetView({ coordinates: selected.feature.geometry.coordinates, properties: { ...selected.feature.properties } })
  } }
  const activeRisk = hazard ? data.hazards?.hazards[hazard] : null
  const showAnimation = Boolean(hazard && activeRisk?.kind === 'inside' && activeRisk.confirmed !== false && !suppressed)
  useEffect(() => { onLearningChange?.(enabled && showAnimation) }, [enabled, showAnimation, onLearningChange])
  if (!enabled) return null

  return <>
    {canProject && !showAnimation && <ARAccidentMarkers items={markers} selectedId={selected?.feature.properties.id ?? null}
      distance={distance} verticalFovDeg={view.verticalFovDeg} suppressed={suppressed} tiltRef={tiltRef} tiltReady={tiltReady}
      onSelect={setSelectedId} />}
    {showAnimation && hazard && data.hazards ? <ARInundationOverlay risks={data.hazards.hazards} selected={hazard}
      onSelect={setHazard} onClose={() => setHazard(null)} suppressed={suppressed}
      live videoRef={videoRef} tiltRef={tiltRef} tiltReady={tiltReady} sourceHorizontalFovDeg={fov}>
      {selected && <><span className="font-bold text-safety-strong">実事故 {selected.feature.properties.year}年・{Math.round(selected.distance)}m</span>
        <button type="button" className="min-h-11 font-bold text-forest-strong" onClick={openScene}>現地の景色を見る</button></>}
    </ARInundationOverlay> : <section className={`ar-risk-dock ${expanded ? '' : 'ar-risk-dock--collapsed'}`} aria-label="実事故と浸水想定">
      <div className="ar-risk-dock-head">
        {canProject && markers.length > 0 && <ARAccidentRadar items={markers} selectedId={selected?.feature.properties.id ?? null} distance={distance} fov={viewFov} />}
        <p className="text-xs text-ink-soft">{accidentFilterLabel(filters)} ／ 表示距離{distance}m</p>
        <button type="button" className="ar-sheet-toggle" aria-expanded={expanded}
          aria-label={expanded ? '詳細をたたむ' : '詳細をひらく'} onClick={() => setExpanded(value => !value)}>
          {expanded ? <ChevronDown size={20} aria-hidden="true" /> : <ChevronUp size={20} aria-hidden="true" />}</button>
      </div>
      {expanded && !canProject && <p className="ar-risk-fallback">{suppressed
        ? 'ピンと浸水の再現を一時停止しています。距離と区域は目安です。'
        : '方位が分かるまで、事故を近い順に表示します。'}</p>}
      {data.accidentError ? <p role="status">{data.accidentError}</p> : !data.accidents ? <p role="status">実事故を確認しています…</p> :
        selected ? <>
          {expanded ? <>
            <AccidentFacts properties={{ ...selected.feature.properties }} compact />
            <ARAccidentWhere item={selected} orientation={canProject} accuracy={accuracy} suppressed={suppressed} />
          </> : <p className="ar-risk-summary">実事故 {selected.feature.properties.year}年・{selected.feature.properties.type ?? '種類不明'}
            ／{accidentPosition(selected, canProject, accuracy, suppressed, true)}</p>}
          <button type="button" className="ar-risk-cta" onClick={openScene}><ImageIcon size={19} aria-hidden="true" />現地の景色を見る</button>
          {expanded && accidents.length > 1 && <details><summary className="cursor-pointer py-2 text-xs">近くの実事故（{distance}m以内 {accidents.length}件・近い順）</summary>
            <div className="ar-accident-list">{accidents.map(item => <button key={item.feature.properties.id} type="button"
              aria-pressed={item.feature.properties.id === selected.feature.properties.id} onClick={() => setSelectedId(item.feature.properties.id)}>
              <span>{item.feature.properties.year}年・{item.feature.properties.type ?? '種類不明'}</span>
              <span>{accidentPosition(item, canProject, accuracy, suppressed, true)}</span>
            </button>)}</div></details>}
        </> : <p>現在の表示範囲・条件で記録を確認できた実事故はありません。</p>}
      {data.accidents?.truncated && <p role="status">件数が多いため一部だけ表示しています。最寄りの全件を保証するものではありません。</p>}
      {data.hazardError && <p role="status">{data.hazardError}</p>}
      {(['flood', 'tsunami'] as const).map(type => {
        const risk = data.hazards?.hazards[type]
        const Icon = type === 'flood' ? Droplets : Waves
        // たたんだときは1行にまとめる。区域外・未収録の注意は短い表記で必ず残す。
        return <div key={type}>
          <div className="ar-risk-hazard-row"><span className="flex items-center gap-2"><Icon size={18} aria-hidden="true" />
            {type === 'flood' ? '洪水' : '津波'}：{risk ? hazardStatusLabel(risk.kind) : data.hazardError ? '取得不能' : '確認中'}
            {!expanded && risk?.kind === 'inside' && risk.zone && <span className="font-bold">{hazardDepthLabel(risk.zone)}</span>}
            {!expanded && risk?.kind === 'outside' && <span className="text-xs">（安全の保証ではありません）</span>}
            {!expanded && risk?.kind === 'no_coverage' && <span className="text-xs">（安全という意味ではありません）</span>}</span>
            {risk?.kind === 'inside' && <button type="button" disabled={suppressed || risk.confirmed === false} onClick={() => setHazard(type)}>
              {risk.confirmed === false ? '位置を確認中' : '深さを見る'}</button>}
          </div>
          {expanded && risk?.kind === 'inside' && risk.zone && <p className="mb-2">想定浸水深 {hazardDepthLabel(risk.zone)}</p>}
          {expanded && risk?.kind === 'outside' && <p className="mb-2 text-xs">{HAZARD_OUTSIDE_NOTICE}</p>}
          {expanded && risk?.kind === 'no_coverage' && <p className="mb-2 text-xs">この地点の公的データは未収録です。安全という意味ではありません。</p>}
        </div>
      })}
      {(data.accidentError || data.hazardError) && <button type="button"
        className="flex items-center gap-2 text-sm text-forest-strong disabled:text-ink-soft"
        disabled={data.hazardRetryAt != null && !data.accidentError} onClick={data.retry}>
        <RotateCw size={16} aria-hidden="true" />
        {data.hazardRetryAt == null ? '再試行' : data.accidentError ? '事故データを再試行'
          : `再試行（${new Date(data.hazardRetryAt).toLocaleTimeString('ja-JP')}以降）`}
      </button>}
      {expanded && <p className="text-xs text-ink-soft">事故出典：警察庁 交通事故統計オープンデータを加工</p>}
    </section>}
  </>
}

function accidentPosition(item: ARAccidentAround, orientation: boolean, accuracy: number, suppressed: boolean, compact = false) {
  if (item.distance <= accuracy) return compact ? '誤差範囲内' : '現在地の誤差範囲内'
  const distance = `約${Math.round(item.distance)}m先`
  if (suppressed) return distance
  const direction = orientation ? `${relativeDirectionLabel(item.relativeAngle)}・` : ''
  return `${direction}${compassLabel(item.bearing)}${compact ? ' ' : 'の方角・'}${distance}`
}

function ARAccidentWhere({ item, orientation, accuracy, suppressed }: {
  item: ARAccidentAround; orientation: boolean; accuracy: number; suppressed: boolean
}) {
  const { roadShape } = item.feature.properties
  const turn = Math.round(Math.abs(item.relativeAngle) / 5) * 5
  const showDirection = orientation && item.distance > accuracy
  return <div className="ar-accident-where">
    <p className="ar-accident-where-main">
      {showDirection ? <ArrowUp size={18} aria-hidden="true" style={{ transform: `rotate(${item.relativeAngle}deg)` }} />
        : <MapPin size={16} aria-hidden="true" />}
      {accidentPosition(item, orientation, accuracy, suppressed)}</p>
    {roadShape && <p className="text-xs">道路形状：{roadShape}</p>}
    {showDirection && !item.inView && <p className="ar-accident-turn" role="status">
      画面の外です。{item.relativeAngle > 0 ? '右' : '左'}へ約{turn}°向くと見えます</p>}
    <p className="text-xs text-ink-soft">過去に事故が記録された地点です（位置は記録の座標で、ずれることがあります）</p>
  </div>
}
