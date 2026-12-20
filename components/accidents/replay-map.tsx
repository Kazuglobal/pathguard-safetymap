'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import mapboxgl from 'mapbox-gl'
import { circle } from '@turf/turf'
import { LocateFixed, Minus, Plus } from 'lucide-react'
import 'mapbox-gl/dist/mapbox-gl.css'
import { total, type ReplayArea, type ReplayPoint } from '@/lib/accidents/replay'
import styles from './replay.module.css'

interface Props {
  area: ReplayArea
  points: ReplayPoint[]
  hour: number | null
  selected: ReplayPoint | null
  onSelect: (point: ReplayPoint) => void
  onReady: (ready: boolean) => void
}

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
  map.addSource('places', { type: 'geojson', data: empty })
  map.addLayer({ id: 'background-points', type: 'circle', source: 'places', paint: {
    'circle-radius': 4.5, 'circle-color': '#426581', 'circle-opacity': 0.74,
    'circle-stroke-width': 1.25, 'circle-stroke-color': '#fff',
  } })
  map.addSource('active', { type: 'geojson', data: empty })
  map.addLayer({ id: 'halo', type: 'circle', source: 'active', paint: {
    'circle-color': '#ff6d24', 'circle-radius': 19, 'circle-opacity': 0.25,
    'circle-radius-transition': { duration: 680 }, 'circle-opacity-transition': { duration: 680 },
  } })
  map.addLayer({ id: 'dots', type: 'circle', source: 'active', paint: {
    'circle-radius': ['interpolate', ['linear'], ['get', 'value'], 1, 7, 5, 12, 15, 17],
    'circle-color': '#ed5418', 'circle-stroke-width': 2, 'circle-stroke-color': '#fff',
  } })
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

export default function ReplayMap({ area, points, hour, selected, onSelect, onReady }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<mapboxgl.Map | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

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

  const fit = useCallback(() => {
    if (!map) return
    const shape = circle([area.longitude, area.latitude], area.radius, { steps: 96, units: 'meters' })
    const bounds = new mapboxgl.LngLatBounds()
    for (const [lng, lat] of shape.geometry.coordinates[0]) bounds.extend([lng, lat])
    map.getSource<mapboxgl.GeoJSONSource>('area')?.setData(shape)
    const width = map.getContainer().clientWidth
    const wide = width >= 900
    map.fitBounds(bounds, {
      duration: 0, padding: { left: wide ? 390 : 24, right: wide ? 75 : 24, top: 22, bottom: 48 },
      retainPadding: false,
    })
  }, [area, map])

  useEffect(() => {
    if (!map) return
    const marker = document.createElement('div')
    marker.className = styles.pin
    marker.setAttribute('aria-label', '検索した場所')
    const center = new mapboxgl.Marker({ element: marker, anchor: 'bottom' })
      .setLngLat([area.longitude, area.latitude]).addTo(map)
    const resize = new ResizeObserver(() => { map.resize(); fit() })
    resize.observe(map.getContainer())
    fit()
    return () => { center.remove(); resize.disconnect() }
  }, [area, fit, map])

  useEffect(() => {
    if (!map || !selected) return
    const ring = document.createElement('div')
    ring.className = styles.selection
    const marker = new mapboxgl.Marker({ element: ring })
      .setLngLat([selected.longitude, selected.latitude]).addTo(map)
    return () => { marker.remove() }
  }, [map, selected])

  useEffect(() => {
    if (!map) return
    map.getSource<mapboxgl.GeoJSONSource>('places')?.setData(collection(points, null))
    const click = (event: mapboxgl.MapMouseEvent) => {
      const { x, y } = event.point
      const [feature] = map.queryRenderedFeatures([[x - 6, y - 6], [x + 6, y + 6]], {
        layers: ['dots', 'background-points'],
      })
      const point = points.find(p => p.id === feature?.properties?.id)
      if (point) onSelect(point)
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

  useEffect(() => {
    if (!map) return
    const active = hour === null ? points : points.filter(p => p.hours[hour])
    map.getSource<mapboxgl.GeoJSONSource>('active')?.setData(collection(active, hour))
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Expand once on each change. Let the map render the transition, without a JS animation loop.
    const instant = { duration: 0 }
    map.setPaintProperty('halo', 'circle-radius-transition', instant)
    map.setPaintProperty('halo', 'circle-opacity-transition', instant)
    map.setPaintProperty('halo', 'circle-radius', 8)
    map.setPaintProperty('halo', 'circle-opacity', 0.65)
    const expand = () => {
      map.setPaintProperty('halo', 'circle-radius-transition', { duration: 680 })
      map.setPaintProperty('halo', 'circle-opacity-transition', { duration: 680 })
      map.setPaintProperty('halo', 'circle-radius', hour === null ? 14 : 24)
      map.setPaintProperty('halo', 'circle-opacity', 0.2)
    }
    map.once('render', expand)
    return () => { map.off('render', expand) }
  }, [map, hour, points])

  return <>
    <div className={styles.canvas} ref={container} />
    {!map && <div className={styles.wait} role="status">
      {failed ? <>地図を読み込めませんでした
        <button onClick={() => { setFailed(false); setAttempt(n => n + 1) }}>もう一度試す</button></>
        : '地図を読み込み中…'}
    </div>}
    <div className={styles.controls}>
      <button disabled={!map} aria-label="検索範囲に戻る" onClick={fit}><LocateFixed /></button>
      <button disabled={!map} aria-label="地図を拡大" onClick={() => map?.zoomIn()}><Plus /></button>
      <button disabled={!map} aria-label="地図を縮小" onClick={() => map?.zoomOut()}><Minus /></button>
    </div>
  </>
}
