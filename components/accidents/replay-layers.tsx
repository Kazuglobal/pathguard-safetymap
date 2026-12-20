'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import mapboxgl from 'mapbox-gl'
import { centerOf, positionOf, walkPosition, type Walk, type Cell } from '@/lib/accidents/family'
import type { ReplayArea, ReplayPoint } from '@/lib/accidents/replay'
import styles from './family.module.css'

export interface Overlays {
  heat: boolean
  cells: Cell[] | null
  walks: Walk[]
  route: number
  meters: number
  collapsed: boolean
}

export function initOverlays(map: mapboxgl.Map) {
  const layers = ['weather-grid', 'distance', 'paths', 'chosen-path']
  for (const id of layers) {
    map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  }
  map.addLayer({ id: 'weather-grid', source: 'weather-grid', type: 'fill', paint: {
    'fill-outline-color': '#366477', 'fill-opacity': .65,
    'fill-color': ['step', ['get', 'count'], '#93d4f7', 2, '#3583ca', 4, '#5132a4'],
  } })
  map.addLayer({ id: 'distance', source: 'distance', type: 'line', paint: {
    'line-color': '#0a554e', 'line-dasharray': [2, 2], 'line-width': 3,
  } })
  for (const id of ['paths', 'chosen-path']) {
    map.addLayer({ id, source: id, type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-width': id === 'paths' ? 8 : 6, 'line-color': id === 'paths' ? '#9696ac' : '#1761d7',
        'line-opacity': id === 'paths' ? .68 : .95 } })
  }
}

export function addHeat(map: mapboxgl.Map) {
  map.addLayer({ id: 'concentration', type: 'heatmap', source: 'active',
    layout: { visibility: 'none' }, paint: {
      'heatmap-weight': ['interpolate', ['linear'], ['get', 'value'], 1, .45, 6, 1],
      'heatmap-intensity': 1.25,
      'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 15, 15, 42, 18, 75],
      'heatmap-opacity': .8,
      'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'],
        0, 'rgba(28,176,181,0)', .12, '#4bc4cc', .36, '#fbdf65', .62, '#fa8131', 1, '#b61249'],
    },
  }, 'halo')
}

interface Props extends Overlays {
  map: mapboxgl.Map
  area: ReplayArea
  selected: ReplayPoint | null
}

export default function ReplayLayers({ map, area, selected, heat, cells, walks, route, meters }: Props) {
  const path = walks[route]
  const [el] = useState(() => document.createElement('div'))
  const marker = useRef<mapboxgl.Marker | null>(null)
  useEffect(() => {
    map.setLayoutProperty('concentration', 'visibility', heat ? 'visible' : 'none')
    map.setLayoutProperty('halo', 'visibility', heat ? 'none' : 'visible')
    map.setPaintProperty('dots', 'circle-opacity', heat ? .48 : 1)
    map.setPaintProperty('dots', 'circle-stroke-opacity', heat ? .5 : 1)
  }, [map, heat])

  useEffect(() => {
    const set = (id: string, features: GeoJSON.Feature[]) => {
      map.getSource<mapboxgl.GeoJSONSource>(id)?.setData({ type: 'FeatureCollection', features })
    }
    const line = (coordinates: number[][]): GeoJSON.Feature => ({
      type: 'Feature', geometry: { type: 'LineString', coordinates }, properties: {},
    })
    set('distance', selected ? [line([centerOf(area), positionOf(selected)])] : [])
    set('paths', walks.map(w => line(w.coords)))
    set('chosen-path', path ? [line(path.coords)] : [])
    const d = .5 / 400
    set('weather-grid', (cells || []).map(({ center: [x, y], count }) => ({
      type: 'Feature', properties: { count },
      geometry: { type: 'Polygon', coordinates: [[[x-d, y-d], [x+d, y-d], [x+d, y+d], [x-d, y+d], [x-d, y-d]]] },
    })))
  }, [map, area, selected, cells, walks, path])

  useEffect(() => {
    if (!path) return
    const m = new mapboxgl.Marker({ element: el, anchor: 'bottom' }).setLngLat(path.coords[0]).addTo(map)
    marker.current = m
    return () => { m.remove(); marker.current = null }
  }, [map, path, el])

  useEffect(() => {
    if (path) marker.current?.setLngLat(walkPosition(path, meters))
  }, [path, meters])

  return path ? createPortal(<svg className={styles.childPin} role="img" aria-label="通学中の子ども" viewBox="0 0 42 54">
    <circle cx="21" cy="21" r="20" fill="#103975" stroke="white" strokeWidth="2"/>
    <path d="M12 37l9 16 9-16" fill="#103975"/>
    <path d="M10 36q1-14 11-14t11 14" fill="#5acade"/>
    <circle cx="21" cy="19" r="10" fill="#ffdebb"/>
    <circle cx="17" cy="20" r="1.3"/><circle cx="25" cy="20" r="1.3"/>
    <path d="M8 15h26m-23 0a10 10 0 0 1 20 0" fill="#ffdf47" stroke="#ffdf47" strokeWidth="3" strokeLinecap="round"/>
  </svg>, el) : null
}
