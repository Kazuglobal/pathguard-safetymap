export function isXRoadTimestamp(value: string, length: 10 | 12 = 12): boolean {
  if (value.length !== length || !/^\d+$/.test(value)) return false

  const date = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
  const time = `${value.slice(8, 10)}:${length === 12 ? value.slice(10, 12) : '00'}`
  const timestamp = `${date}T${time}:00.000Z`
  const parsed = new Date(timestamp)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === timestamp
}

/** JARTIC publishes five-minute measurements about 20 minutes after observation. */
export function latestXRoadRoadTimestamp(now = Date.now()): string {
  const jstOffset = 9 * 60 * 60_000
  const availabilityDelay = 30 * 60_000
  const interval = 5 * 60_000
  const jst = Math.floor((now + jstOffset - availabilityDelay) / interval) * interval
  return new Date(jst).toISOString().slice(0, 16).replace(/\D/g, '')
}

export function hasValidXRoadTimeRange(
  params: URLSearchParams,
  startKey: string,
  endKey: string,
  length: 10 | 12 = 12,
): boolean {
  const [from, ...extraStarts] = params.getAll(startKey)
  const [to, ...extraEnds] = params.getAll(endKey)
  if (from === undefined && to === undefined) return true

  return extraStarts.length === 0 && extraEnds.length === 0 &&
    from !== undefined && to !== undefined &&
    isXRoadTimestamp(from, length) && isXRoadTimestamp(to, length) && from <= to
}

// The road layer's client generates one filter with fixed fields and operators.
const coordinate = '(-?\\d+(?:\\.\\d+)?)'
const roadFilter = new RegExp(
  `^(?:"道路種別"|道路種別)=([0-9]{1,2}) AND (?:"時間コード"|時間コード)=(\\d{12}) AND ` +
  `BBOX\\((?:"ジオメトリ"|ジオメトリ),${coordinate},${coordinate},${coordinate},${coordinate},'EPSG:4326'\\)$`,
)

function formatRoadFilter(roadType: string, timeCode: string, bounds: readonly (string | number)[]): string {
  return `道路種別=${roadType} AND 時間コード=${timeCode} AND BBOX(ジオメトリ,${bounds.join(',')},'EPSG:4326')`
}

function canonicalRoadFilter(value: string): string | null {
  const match = value.length <= 200 ? roadFilter.exec(value) : null
  if (!match || match[0] !== value || !isXRoadTimestamp(match[2])) return null

  const bounds = match.slice(3)
  const [west, south, east, north] = bounds.map(Number)
  const valid = west >= -180 && east <= 180 && west <= east &&
    south >= -90 && north <= 90 && south <= north
  // Existing clients may quote field names. JARTIC's gateway accepts the canonical unquoted form.
  return valid ? formatRoadFilter(match[1], match[2], bounds) : null
}

const ROAD_LAYER = 't_travospublic_measure_5m'
const FIVE_MINUTE_LAYER = 'jartic:traffic_5min_fix'
const HOURLY_LAYER = 'jartic:traffic_60min_fix'
const MAX_FEATURES = 5000
const WFS_PARAMS = {
  service: 'WFS',
  version: '2.0.0',
  request: 'GetFeature',
  outputFormat: 'application/json',
  srsName: 'EPSG:4326',
  exceptions: 'application/json',
}

const minuteKeys = ['YYYYMMDDHHMM_FROM', 'YYYYMMDDHHMM_TO'] as const
const hourlyKeys = ['YYYYMMDDHH_FROM', 'YYYYMMDDHH_TO'] as const
const trafficSelectors = {
  MSTRKCODE: /^\d{1,7}(?:,\d{1,7})*(?![\s\S])/,
  MESHCODE: /^(?:\d{4}-\d{2}-\d{2}|\d{8})(?:,(?:\d{4}-\d{2}-\d{2}|\d{8}))*(?![\s\S])/,
  PLACE_NAME: /^[\p{L}\p{M}\p{N} ・･.－−‐ー()（）/／-]+(?:,[\p{L}\p{M}\p{N} ・･.－−‐ー()（）/／-]+)*(?![\s\S])/u,
}
type TrafficSelector = keyof typeof trafficSelectors
const trafficSelectorKeys = Object.keys(trafficSelectors) as TrafficSelector[]
const knownKeys = new Set([
  ...Object.keys(WFS_PARAMS), 'typeName', 'typeNames', 'count', 'maxFeatures', 'bbox', 'cql_filter',
  ...trafficSelectorKeys, ...minuteKeys, ...hourlyKeys,
])

/** Rebuild the WFS request using only the shapes supported by the application. */
export function parseXRoadQuery(input: URLSearchParams): URLSearchParams | null {
  const seen = new Set<string>()
  for (const key of input.keys()) {
    if (!knownKeys.has(key)) continue
    if (seen.has(key)) return null
    seen.add(key)
  }

  for (const [key, value] of Object.entries(WFS_PARAMS)) {
    if (input.has(key) && input.get(key) !== value) return null
  }
  if ((input.has('typeNames') && input.has('typeName')) ||
      (input.has('count') && input.has('maxFeatures')) ||
      input.has('bbox')) return null

  const layer = input.get('typeNames') ?? input.get('typeName')
  const count = input.get('count') ?? input.get('maxFeatures') ?? String(MAX_FEATURES)
  if (!/^[1-9]\d{0,3}(?![\s\S])/.test(count) || Number(count) > MAX_FEATURES) return null

  const query = new URLSearchParams({ ...WFS_PARAMS, count })
  const filter = input.get('cql_filter')
  const selectors = trafficSelectorKeys.filter(key => input.has(key))
  if (layer === ROAD_LAYER) {
    // The spatial constraint belongs to the road layer's CQL filter.
    const canonicalFilter = filter && canonicalRoadFilter(filter)
    if (!canonicalFilter || selectors.length ||
        [...minuteKeys, ...hourlyKeys].some(key => input.has(key))) return null
    query.set('typeNames', layer)
    query.set('cql_filter', canonicalFilter)
    return query
  }

  if (layer !== FIVE_MINUTE_LAYER && layer !== HOURLY_LAYER) return null
  if (filter !== null || selectors.length !== 1) return null
  const selector = selectors[0]
  const value = input.get(selector)
  if (!value || value.length > 250 || !trafficSelectors[selector].test(value) ||
      value.split(',').some(item => !item.trim())) return null

  const [fromKey, toKey] = layer === HOURLY_LAYER ? hourlyKeys : minuteKeys
  const unusedKeys = layer === HOURLY_LAYER ? minuteKeys : hourlyKeys
  const from = input.get(fromKey)
  const to = input.get(toKey)
  if (!from || !to || unusedKeys.some(key => input.has(key)) ||
      !hasValidXRoadTimeRange(input, fromKey, toKey, layer === HOURLY_LAYER ? 10 : 12)) return null

  query.set('typeName', layer)
  query.set(selector, value)
  query.set(fromKey, from)
  query.set(toKey, to)
  return query
}

export function buildXRoadRoadQuery(
  latitude: number,
  longitude: number,
  radius: number,
  dateTime: string,
  roadType: string,
): URLSearchParams {
  if (!isXRoadTimestamp(dateTime)) throw new Error('日時は YYYYMMDDHHMM 形式で指定してください')
  const latOffset = radius / 111000
  const lonOffset = radius / (111000 * Math.cos(latitude * Math.PI / 180))
  const west = longitude - lonOffset
  const south = latitude - latOffset
  const east = longitude + lonOffset
  const north = latitude + latOffset
  const minute = Math.floor(Number(dateTime.slice(10)) / 5) * 5
  const timeCode = dateTime.slice(0, 10) + String(minute).padStart(2, '0')
  const filter = formatRoadFilter(roadType, timeCode, [west, south, east, north])
  return new URLSearchParams({ typeNames: ROAD_LAYER, cql_filter: filter })
}

export function buildXRoadTrafficQuery(
  selector: TrafficSelector,
  value: string,
  from: string,
  to: string,
  isHourly: boolean,
): URLSearchParams {
  const [fromKey, toKey] = isHourly ? hourlyKeys : minuteKeys
  return new URLSearchParams({
    typeName: isHourly ? HOURLY_LAYER : FIVE_MINUTE_LAYER,
    [selector]: value,
    [fromKey]: isHourly ? from.slice(0, 10) : from,
    [toKey]: isHourly ? to.slice(0, 10) : to,
  })
}
