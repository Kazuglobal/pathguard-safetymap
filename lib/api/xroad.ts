/** Browser client for the authenticated same-origin xROAD proxy. */
import { buildXRoadRoadQuery, buildXRoadTrafficQuery } from './xroad-query'

export class XRoadAPIError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'XRoadAPIError'
  }
}

async function fetchXRoadProxy(query: URLSearchParams) {
  const response = await fetch(`/api/xroad-proxy?${query}`, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new XRoadAPIError('xROAD APIでエラーが発生しました', response.status)
  return response.json()
}

export function fetchFromXRoad(url: string) {
  return fetchXRoadProxy(new URL(url).searchParams)
}

/** Get road observations within the radius at a five-minute timestamp. */
export async function getRoadData(
  latitude: number,
  longitude: number,
  radius: number = 1000,
  dateTime: string,
  roadType: string = '3',
) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
    throw new Error('緯度または経度の値が範囲外です。正しい値を指定してください。')
  }
  return fetchXRoadProxy(buildXRoadRoadQuery(latitude, longitude, radius, dateTime, roadType))
}

export function getTrafficData(observationCodes: string, from: string, to: string, isHourly = false) {
  return fetchXRoadProxy(buildXRoadTrafficQuery('MSTRKCODE', observationCodes, from, to, isHourly))
}

export function getTrafficDataByPlace(placeName: string, from: string, to: string, isHourly = false) {
  return fetchXRoadProxy(buildXRoadTrafficQuery('PLACE_NAME', placeName, from, to, isHourly))
}

export function getTrafficDataByMeshCode(meshCodes: string, from: string, to: string, isHourly = false) {
  return fetchXRoadProxy(buildXRoadTrafficQuery('MESHCODE', meshCodes, from, to, isHourly))
}
