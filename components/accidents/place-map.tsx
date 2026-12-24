'use client'

import { useEffect, useRef, useState } from 'react'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'

import type { Around } from '@/hooks/use-accident-places'
import { useEventCallback } from '@/hooks/use-event-callback'
import { countedCircle, NUMBERED_PLACES, placePoints, startingBounds } from '@/lib/accidents/place-map-data'
import type { RankedPlace } from '@/lib/accidents/places'
import { tankenTokens } from '@/lib/design/tanken'

const SOURCE = 'accident-places'
const CHOSEN = 'accident-place-chosen'
const AREA = 'accident-place-area'
const TAP_LAYERS = ['accident-places-top', 'accident-places-rest']
/** 指でねらいやすいように、押したところから少し離れた丸も選べるようにする(px) */
const TAP_SLACK = 14
const NOTHING: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
const JAPAN: [[number, number], [number, number]] = [[128.5, 30.5], [146, 45.6]]
const FONT = ['DIN Pro Bold', 'Arial Unicode MS Bold']

const LOCALE = {
  'Map.Title': '事故が多い場所の地図',
  'NavigationControl.ZoomIn': '拡大',
  'NavigationControl.ZoomOut': '縮小',
  'NavigationControl.ResetBearing': '北向きに戻す',
  'AttributionControl.ToggleAttribution': '地図の出典を表示',
}

function addLayers(map: mapboxgl.Map) {
  const { ink, card, accentStrong } = tankenTokens.color
  const top: mapboxgl.FilterSpecification = ['<=', ['get', 'number'], NUMBERED_PLACES]
  map.addSource(SOURCE, { type: 'geojson', data: NOTHING })
  map.addSource(CHOSEN, { type: 'geojson', data: NOTHING })
  map.addSource(AREA, { type: 'geojson', data: NOTHING })
  map.addLayer({ id: 'accident-place-area-fill', type: 'fill', source: AREA, paint: { 'fill-color': accentStrong, 'fill-opacity': 0.14 } })
  map.addLayer({ id: 'accident-place-area-line', type: 'line', source: AREA, paint: { 'line-color': accentStrong, 'line-width': 2, 'line-dasharray': [2, 1.5] } })
  map.addLayer({
    id: 'accident-places-rest', type: 'circle', source: SOURCE, minzoom: 12, filter: ['!', top],
    layout: { 'circle-sort-key': ['-', 0, ['get', 'number']] },
    paint: {
      'circle-color': ['get', 'color'], 'circle-opacity': 0.8, 'circle-stroke-color': card, 'circle-stroke-width': 1.5,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 4, 15, 9, 18, 14],
    },
  })
  map.addLayer({
    id: 'accident-places-rest-count', type: 'symbol', source: SOURCE, minzoom: 14.5, filter: ['!', top],
    layout: { 'text-field': ['concat', ['to-string', ['get', 'count']], '件'], 'text-font': FONT, 'text-size': 11, 'text-offset': [0, 1.5], 'symbol-sort-key': ['get', 'number'] },
    paint: { 'text-color': ink, 'text-halo-color': card, 'text-halo-width': 1.5 },
  })
  // 白い丸に濃い数字。色のふちは件数の段階(アプリの地図のしるしと同じ組み立て)
  map.addLayer({
    id: 'accident-places-top', type: 'circle', source: SOURCE, filter: top,
    layout: { 'circle-sort-key': ['-', 0, ['get', 'number']] },
    paint: { 'circle-color': card, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 10, 13, 13, 16, 16], 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 3.5 },
  })
  map.addLayer({
    id: 'accident-places-top-number', type: 'symbol', source: SOURCE, filter: top,
    layout: { 'text-field': ['to-string', ['get', 'number']], 'text-font': FONT, 'text-size': 13, 'symbol-sort-key': ['get', 'number'], 'text-padding': 0 },
    paint: { 'text-color': ink },
  })
  map.addLayer({ id: 'accident-place-chosen-circle', type: 'circle', source: CHOSEN, paint: { 'circle-color': ['get', 'color'], 'circle-radius': 18, 'circle-stroke-color': card, 'circle-stroke-width': 4 } })
  map.addLayer({
    id: 'accident-place-chosen-number', type: 'symbol', source: CHOSEN,
    layout: { 'text-field': ['to-string', ['get', 'number']], 'text-font': FONT, 'text-size': 15, 'text-allow-overlap': true, 'text-ignore-placement': true },
    paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(67,57,43,.55)', 'text-halo-width': 1 },
  })
}

/** 番号つきの場所(と、現在地・学校)がすべて入る範囲 */
function viewBounds(ranked: readonly RankedPlace[], around: Around | null): mapboxgl.LngLatBounds | null {
  const bounds = startingBounds(ranked)
  if (!bounds && !around) return null
  const box = new mapboxgl.LngLatBounds(...(bounds ?? [[around!.longitude, around!.latitude], [around!.longitude, around!.latitude]]))
  return around ? box.extend([around.longitude, around.latitude]) : box
}
const FIT = { padding: { top: 30, bottom: 30, left: 30, right: 56 }, maxZoom: 15.5 }

const setData = (map: mapboxgl.Map, source: string, data: GeoJSON.GeoJSON) => (map.getSource(source) as mapboxgl.GeoJSONSource | undefined)?.setData(data)

interface PlaceMapProps {
  ranked: readonly RankedPlace[]
  chosen: RankedPlace | null
  around: (Around & { label: string }) | null
  /** これが変わったときだけ、番号つきの場所が入る範囲へ地図を動かす */
  viewKey: string
  onChoose: (id: string) => void
}

export default function PlaceMap({ ranked, chosen, around, viewKey, onChoose }: PlaceMapProps) {
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<mapboxgl.Map | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // 一覧が読めてから地図を作り、はじめからその町を出す(日本全体から動くのを見せない)
  const [begun, setBegun] = useState(false)
  useEffect(() => { if (viewKey) setBegun(true) }, [viewKey])
  const moved = useRef('')
  const start = useEventCallback(() => { moved.current = viewKey; return viewBounds(ranked, around) ?? JAPAN })

  const tap = useEventCallback((event: mapboxgl.MapMouseEvent) => {
    const { x, y } = event.point
    const box: [mapboxgl.PointLike, mapboxgl.PointLike] = [[x - TAP_SLACK, y - TAP_SLACK], [x + TAP_SLACK, y + TAP_SLACK]]
    const near = event.target.queryRenderedFeatures(box, { layers: TAP_LAYERS.filter((id) => event.target.getLayer(id)) })
    const best = near.reduce<{ id: string; gap: number } | null>((found, { geometry, properties }) => {
      if (geometry.type !== 'Point' || !properties) return found
      const at = event.target.project(geometry.coordinates as [number, number])
      const gap = Math.hypot(at.x - x, at.y - y)
      return !found || gap < found.gap ? { id: String(properties.id), gap } : found
    }, null)
    if (best) onChoose(best.id)
  })

  useEffect(() => {
    if (!begun) return
    const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN
    if (!token || !container.current || !mapboxgl.supported()) { setFailed(true); return }
    setFailed(false)
    const instance = new mapboxgl.Map({
      container: container.current, accessToken: token, style: 'mapbox://styles/mapbox/streets-v12', language: 'ja', locale: LOCALE,
      bounds: start(), fitBoundsOptions: FIT, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false,
    })
    instance.touchZoomRotate.disableRotation()
    instance.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-left')
    instance.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right')
    let ready = false
    instance.on('load', () => { ready = true; addLayers(instance); setMap(instance) })
    // 地図の一部の画像が読めないだけなら、そのまま使えるようにしておく
    instance.on('error', () => { if (!ready) setFailed(true) })
    instance.on('click', tap)
    for (const layer of TAP_LAYERS) {
      instance.on('mouseenter', layer, () => { instance.getCanvas().style.cursor = 'pointer' })
      instance.on('mouseleave', layer, () => { instance.getCanvas().style.cursor = '' })
    }
    const observer = new ResizeObserver(() => instance.resize())
    observer.observe(container.current)
    return () => { observer.disconnect(); setMap(null); instance.remove() }
  }, [begun, attempt, tap, start])

  useEffect(() => { if (map) setData(map, SOURCE, placePoints(ranked)) }, [map, ranked])

  useEffect(() => {
    if (!map) return
    setData(map, CHOSEN, chosen ? placePoints([chosen]) : NOTHING)
    setData(map, AREA, chosen ? countedCircle(chosen.place) : NOTHING)
  }, [map, chosen])

  // 見る範囲が変わったら、番号つきの場所がすべて入るように動かす。条件を変えただけのときと、場所を選んでいるときは動かさない
  useEffect(() => {
    if (!map || !viewKey || moved.current === viewKey) return
    moved.current = viewKey
    const box = viewBounds(ranked, around)
    if (box && !chosen) map.fitBounds(box, { ...FIT, duration: 700 })
  }, [map, ranked, around, chosen, viewKey])

  const chosenId = chosen?.place.id
  useEffect(() => {
    if (!map || !chosen) return
    map.easeTo({ center: [chosen.place.longitude, chosen.place.latitude], zoom: Math.max(map.getZoom(), 16.5), duration: 700 })
    // 条件を変えて番号だけが変わったときは、地図を動かさない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, chosenId])

  useEffect(() => {
    if (!map || !around) return
    const element = document.createElement('div')
    element.className = 'pg-accident-origin'
    element.textContent = around.label
    const marker = new mapboxgl.Marker({ element, anchor: 'bottom' }).setLngLat([around.longitude, around.latitude]).addTo(map)
    return () => { marker.remove() }
  }, [map, around])

  return (
    <div className="pg-accident-map relative h-full overflow-hidden bg-paper-deep">
      <div ref={container} className="h-full w-full" />
      {!map && !failed && <p role="status" className="absolute inset-0 flex items-center justify-center text-sm text-ink-soft">地図を読み込み中…</p>}
      {failed && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-paper-card p-6 text-center">
          <p>地図を読み込めませんでした。<br />下の一覧は、そのまま使えます。</p>
          <button type="button" className="min-h-11 rounded-full border border-border bg-card px-5 font-bold" onClick={() => setAttempt((count) => count + 1)}>もう一度読み込む</button>
        </div>
      )}
    </div>
  )
}
