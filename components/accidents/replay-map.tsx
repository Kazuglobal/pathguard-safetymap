'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import mapboxgl from 'mapbox-gl'
import { circle } from '@turf/turf'
import { LocateFixed, Minus, Plus } from 'lucide-react'
import 'mapbox-gl/dist/mapbox-gl.css'
import { dotScale, heatIntensity, hourCounts, mostDotsInAnHour, total, type ReplayArea, type ReplayPoint } from '@/lib/accidents/replay'
import styles from './replay.module.css'
import ReplayLayers, { addHeat, initOverlays, type Overlays } from './replay-layers'

interface Props {
  overlays: Overlays
  area: ReplayArea
  points: ReplayPoint[]
  hour: number | null
  selected: ReplayPoint | null
  touring: boolean
  onInteract: () => void
  onSelect: (point: ReplayPoint) => void
  onReady: (ready: boolean) => void
}

// 点の半径: 1件・5件・15件。大きく拡大したときは、点の数によらず元の大きさにもどす
const byCount = (one: number, five: number, fifteen: number): mapboxgl.ExpressionSpecification =>
  ['interpolate', ['linear'], ['get', 'value'], 1, one, 5, five, 15, fifteen]
const dotRadius = (scale: number): mapboxgl.ExpressionSpecification => ['interpolate', ['linear'], ['zoom'],
  11, byCount(3 * scale, 5 * scale, 8 * scale), 14.5, byCount(7 * scale, 12 * scale, 17 * scale), 16.5, byCount(7, 12, 17)]
const dotStroke = (scale: number): mapboxgl.ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 11, scale, 14, 2 * scale, 16.5, 2]
const otherRadius = (scale: number): mapboxgl.ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 11, 2 * scale, 14, 4.5 * scale, 16.5, 4.5]

// 上の式の1件の点と、ヒートマップのにじみ(replay-layers の addHeat)の、その縮尺での大きさ
const sizeAt = (zoom: number, [low, small]: [number, number], [high, large]: [number, number]) =>
  small + (large - small) * Math.min(1, Math.max(0, (zoom - low) / (high - low)))
const dotSize = (zoom: number) => sizeAt(zoom, [11, 3], [14.5, 7])
const blurSize = (zoom: number) => sizeAt(zoom, [10, 15], [15, 42])
/** 画面での円の半径(px) */
const circleSize = ({ latitude, radius }: ReplayArea, zoom: number) =>
  radius / (40_075_016.686 * Math.cos(latitude * Math.PI / 180) / (512 * 2 ** zoom))

function addLayers(map: mapboxgl.Map) {
  // Keep schools and transit landmarks, remove retail icons competing with the accident dots.
  if (map.getLayer('poi-label')) {
    map.setFilter('poi-label', ['match', ['get', 'maki'], ['school', 'college', 'hospital', 'park'], true, false])
  }
  const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
  map.addSource('area', { type: 'geojson', data: empty })
  map.addLayer({ id: 'tint', type: 'fill', source: 'area', paint: {
    'fill-color': '#087763', 'fill-opacity': 0.055,
  } })
  map.addLayer({ id: 'boundary', type: 'line', source: 'area', paint: {
    'line-color': '#087763', 'line-dasharray': [3, 2], 'line-width': 2,
  } })
  initOverlays(map)
  map.addSource('places', { type: 'geojson', data: empty })
  map.addLayer({ id: 'background-points', type: 'circle', source: 'places', paint: {
    'circle-radius': otherRadius(1),
    'circle-color': '#426581', 'circle-opacity': 0.74,
    'circle-stroke-width': 1.25, 'circle-stroke-color': '#fff',
  } })
  map.addSource('active', { type: 'geojson', data: empty })
  map.addLayer({ id: 'halo', type: 'circle', source: 'active', paint: {
    'circle-color': '#ff6d24', 'circle-radius': 10, 'circle-opacity': 0.2,
    'circle-radius-transition': { duration: 680 }, 'circle-opacity-transition': { duration: 680 },
  } })
  // 件数の多い点を上に重ねる
  map.addLayer({ id: 'dots', type: 'circle', source: 'active', layout: { 'circle-sort-key': ['get', 'value'] }, paint: {
    'circle-radius': dotRadius(1),
    'circle-color': ['step', ['get', 'value'], '#f38b20', 2, '#e74724', 5, '#aa164e'],
    'circle-stroke-width': dotStroke(1),
    'circle-stroke-color': '#fff',
  } })
  addHeat(map)
}

function collection(points: ReplayPoint[], hour: number | null): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: points.map(p => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.longitude, p.latitude] },
      properties: { id: p.id, value: hour === null ? total(p.hours) : p.hours[hour] },
    })),
  }
}

export default function ReplayMap({ overlays, area, points, hour, selected, touring, onInteract, onSelect, onReady }: Props) {
  const { walks, collapsed } = overlays
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<mapboxgl.Map | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  /** 円の全体を出したときの地図の縮尺 */
  const [wholeZoom, setWholeZoom] = useState(14)

  useEffect(() => {
    const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN
    if (!token || !container.current) { setFailed(true); return }
    let instance: mapboxgl.Map
    try {
      instance = new mapboxgl.Map({
        container: container.current, accessToken: token.trim(), style: 'mapbox://styles/mapbox/streets-v12',
        language: 'ja', center: [139.9715, 35.8623], zoom: 14, dragRotate: false, pitchWithRotate: false,
        locale: { 'Map.Title': '周辺の事故地点', 'AttributionControl.ToggleAttribution': '地図の出典' },
      })
    } catch {
      setFailed(true)
      return
    }
    instance.touchZoomRotate.disableRotation()
    const timer = window.setTimeout(() => setFailed(true), 20000)
    instance.once('load', () => {
      clearTimeout(timer)
      addLayers(instance)
      setFailed(false)
      setMap(instance)
      onReady(true)
    })
    return () => {
      clearTimeout(timer)
      instance.remove()
      onReady(false)
    }
  }, [attempt, onReady])

  useEffect(() => {
    if (!map) return
    const manualMove = (event: mapboxgl.MapEventOf<'movestart'>) => {
      if (event.originalEvent) onInteract()
    }
    map.on('movestart', manualMove)
    return () => {
      map.off('movestart', manualMove)
    }
  }, [map, onInteract])

  const fit = useCallback(() => {
    if (!map) return
    const shape = circle([area.longitude, area.latitude], area.radius, { steps: 96, units: 'meters' })
    const bounds = new mapboxgl.LngLatBounds()
    if (walks.length) {
      bounds.extend([area.longitude, area.latitude])
      for (const walk of walks) for (const coord of walk.coords) bounds.extend(coord)
    } else for (const [lng, lat] of shape.geometry.coordinates[0]) bounds.extend([lng, lat])
    map.getSource<mapboxgl.GeoJSONSource>('area')?.setData(shape)
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    const wide = width >= 900
    // 小さいスマホで検索の欄を開いていると、地図は150pxほどの高さしかない。円とピンを、左上のボタンの下ではなく右に置く
    const low = height < 200 && !walks.length
    const padding = low ? { left: 180, right: 52, top: 10, bottom: 40 }
      : { left: wide && !collapsed ? 385 : 24, right: wide ? 75 : 24, top: walks.length ? 65 : wide ? 30 : 46, bottom: 56 }
    map.fitBounds(bounds, { duration: 0, maxZoom: 17, padding, retainPadding: false })
    setWholeZoom(map.getZoom())
  }, [area, map, walks, collapsed])

  useEffect(() => {
    if (!map) return
    const marker = document.createElement('div')
    marker.className = styles.pin
    marker.setAttribute('aria-label', '検索した場所')
    const center = new mapboxgl.Marker({ element: marker, anchor: 'bottom' })
      .setLngLat([area.longitude, area.latitude]).addTo(map)
    return () => { center.remove() }
  }, [area, map])

  useEffect(() => {
    if (!map) return
    const focus = (animate: boolean) => {
      if (!selected) { fit(); return }
      const wide = !collapsed && map.getContainer().clientWidth >= 900
      map.flyTo({
        center: [selected.longitude, selected.latitude],
        offset: [wide ? 158 : 0, 0],
        zoom: touring ? 16.6 : Math.max(15.5, map.getZoom()),
        duration: animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1150 : 0,
      })
    }
    let width = map.getContainer().clientWidth
    let height = map.getContainer().clientHeight
    map.resize()
    focus(true)
    const resize = new ResizeObserver(() => {
      const el = map.getContainer()
      if (width === el.clientWidth && height === el.clientHeight) return
      width = el.clientWidth
      height = el.clientHeight
      map.resize()
      focus(false)
    })
    resize.observe(map.getContainer())
    return () => { resize.disconnect() }
  }, [map, fit, selected, touring, collapsed])

  useEffect(() => {
    if (!map || !selected) return
    const ring = document.createElement('div')
    ring.className = styles.selection
    const label = document.createElement('span')
    label.textContent = hour !== null && !selected.hours[hour]
      ? `他の時間に${total(selected.hours)}件`
      : `${hour === null ? total(selected.hours) : selected.hours[hour]}件`
    ring.appendChild(label)
    const marker = new mapboxgl.Marker({ element: ring })
      .setLngLat([selected.longitude, selected.latitude]).addTo(map)
    return () => { marker.remove() }
  }, [map, selected, hour])

  useEffect(() => {
    if (!map) return
    map.getSource<mapboxgl.GeoJSONSource>('places')?.setData(collection(points, null))
    const click = (event: mapboxgl.MapMouseEvent) => {
      const { x, y } = event.point
      const features = map.queryRenderedFeatures([[x - 8, y - 8], [x + 8, y + 8]], {
        layers: ['dots', 'background-points'],
      })
      // When dots overlap, use the closest center, independent of layer drawing order.
      const ids = new Set(features.map(f => f.properties?.id))
      let nearest: ReplayPoint | undefined
      let distance = Infinity
      for (const point of points) {
        if (!ids.has(point.id)) continue
        const d = event.point.dist(map.project([point.longitude, point.latitude]))
        if (d < distance) { distance = d; nearest = point }
      }
      if (nearest) onSelect(nearest)
    }
    const enter = () => { map.getCanvas().style.cursor = 'pointer' }
    const leave = () => { map.getCanvas().style.cursor = '' }
    map.on('click', click)
    map.on('mouseenter', 'background-points', enter)
    map.on('mouseleave', 'background-points', leave)
    return () => {
      map.off('click', click)
      map.off('mouseenter', 'background-points', enter)
      map.off('mouseleave', 'background-points', leave)
    }
  }, [map, points, onSelect])

  // 点の数に合わせた縮尺。時間を1つずつ見ているあいだは、いちばん点の多い時間に合わせて変えない
  const allDay = hour === null
  const circlePixels = circleSize(area, wholeZoom)
  const scale = useMemo(() => dotScale(allDay ? points.length : mostDotsInAnHour(points), circlePixels, dotSize(wholeZoom)),
    [points, allDay, circlePixels, wholeZoom])
  useEffect(() => {
    if (!map) return
    const counts = hourCounts(points)
    const intensity = heatIntensity(allDay ? total(counts) : Math.max(...counts), circlePixels, blurSize(wholeZoom))
    map.setPaintProperty('dots', 'circle-radius', dotRadius(scale))
    map.setPaintProperty('dots', 'circle-stroke-width', dotStroke(scale))
    // ほかの時間の地点は、いま見ている時間の点をじゃましないように、数が多いほどうすくする
    const others = dotScale(points.length, circlePixels, dotSize(wholeZoom))
    map.setPaintProperty('background-points', 'circle-radius', otherRadius(others))
    map.setPaintProperty('background-points', 'circle-stroke-width', 1.25 * others)
    map.setPaintProperty('background-points', 'circle-opacity', 0.74 * Math.sqrt(others))
    map.setPaintProperty('concentration', 'heatmap-intensity',
      ['interpolate', ['linear'], ['zoom'], wholeZoom, intensity, wholeZoom + 3, Math.min(1.25, intensity * 6)])
  }, [map, points, allDay, scale, circlePixels, wholeZoom])

  useEffect(() => {
    if (!map) return
    const active = hour === null ? points : points.filter(p => p.hours[hour])
    map.getSource<mapboxgl.GeoJSONSource>('active')?.setData(collection(active, hour))
    // 点が多いときに輪が重なって点をかくさないよう、点と同じ縮尺で小さく、うすくする
    const [far, near] = hour === null ? [5, 14] : [10, 24]
    const settle = (duration: number) => {
      map.setPaintProperty('halo', 'circle-radius-transition', { duration })
      map.setPaintProperty('halo', 'circle-opacity-transition', { duration })
      map.setPaintProperty('halo', 'circle-radius', ['interpolate', ['linear'], ['zoom'], 11, far * scale, 14.5, near * scale, 16.5, near])
      map.setPaintProperty('halo', 'circle-opacity', 0.2 * scale)
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { settle(0); return }
    // Expand once on each change. Let the map render the transition, without a JS animation loop.
    const instant = { duration: 0 }
    map.setPaintProperty('halo', 'circle-radius-transition', instant)
    map.setPaintProperty('halo', 'circle-opacity-transition', instant)
    map.setPaintProperty('halo', 'circle-radius', 8 * scale)
    map.setPaintProperty('halo', 'circle-opacity', 0.65 * scale)
    const expand = () => settle(680)
    map.once('render', expand)
    return () => { map.off('render', expand) }
  }, [map, hour, points, scale])

  return <>
    <div className={styles.canvas} ref={container} />
    {map && <ReplayLayers {...overlays} map={map} area={area} selected={selected} />}
    {!map && <div className={styles.wait} role="status">
      {failed ? <>地図を読み込めませんでした
        <button onClick={() => { setFailed(false); setAttempt(n => n + 1) }}>もう一度試す</button></>
        : '地図を読み込み中…'}
    </div>}
    <div className={styles.controls}>
      <button disabled={!map} aria-label="検索範囲に戻る" onClick={() => { onInteract(); fit() }}><LocateFixed /></button>
      <button disabled={!map} aria-label="地図を拡大" onClick={() => { onInteract(); map?.zoomIn() }}><Plus /></button>
      <button disabled={!map} aria-label="地図を縮小" onClick={() => { onInteract(); map?.zoomOut() }}><Minus /></button>
    </div>
  </>
}
