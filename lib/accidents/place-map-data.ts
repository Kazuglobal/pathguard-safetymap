// 事故が多い場所を地図に描くためのデータ(GeoJSON)と、色・大きさの決まり。

import { HOTSPOT_TIER_COLORS, hotspotTier } from '@/lib/traffic-accident/hotspot-presentation'
import { ACCIDENT_PLACES_META, type RankedPlace } from './places'

/** 番号つきの丸で出す数。これより下の順位は、近づいたときに小さな丸で出す */
export const NUMBERED_PLACES = 20

export interface PlacePoint {
  id: string
  number: number
  count: number
  color: string
}

/** 件数の段階の色は、アプリの地図の「事故多発地点」と同じ */
export function placePoints(ranked: readonly RankedPlace[]): GeoJSON.FeatureCollection<GeoJSON.Point, PlacePoint> {
  return {
    type: 'FeatureCollection',
    features: ranked.map(({ place, count, number }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [place.longitude, place.latitude] },
      properties: { id: place.id, number, count, color: HOTSPOT_TIER_COLORS[hotspotTier(count)] },
    })),
  }
}

/** 数えた範囲(半径30m)の円 */
export function countedCircle({ latitude, longitude }: { latitude: number; longitude: number }): GeoJSON.Feature<GeoJSON.Polygon> {
  const steps = 48
  const lat = ACCIDENT_PLACES_META.radiusMeters / 110_950
  const lng = ACCIDENT_PLACES_META.radiusMeters / (111_320 * Math.cos((latitude * Math.PI) / 180))
  const ring = Array.from({ length: steps + 1 }, (_, step) => {
    const turn = ((step % steps) / steps) * 2 * Math.PI
    return [longitude + Math.cos(turn) * lng, latitude + Math.sin(turn) * lat]
  })
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }
}

/** はじめに地図に入れる範囲 [[西, 南], [東, 北]]。番号つきの場所がすべて入る広さ */
export function startingBounds(ranked: readonly RankedPlace[]): [[number, number], [number, number]] | null {
  const shown = ranked.slice(0, NUMBERED_PLACES).map(({ place }) => place)
  if (shown.length === 0) return null
  const latitudes = shown.map(({ latitude }) => latitude)
  const longitudes = shown.map(({ longitude }) => longitude)
  return [[Math.min(...longitudes), Math.min(...latitudes)], [Math.max(...longitudes), Math.max(...latitudes)]]
}
