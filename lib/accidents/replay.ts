// 「事故の再生」(/accidents/replay)の数え方。ある地点のまわりで起きた事故を、時間帯ごとに数える。

import { placesAround, singlesAround, type AreaIndex } from './areas'
import { placeTitle } from './place-text'
import { TIME_SLOTS, accidentOf, metersBetween, type AccidentPlace, type AccidentRecord, type Participant, type TimeSlot } from './places'

export const RADII = [300, 500, 1000, 3000] as const

export interface ReplayArea {
  latitude: number
  longitude: number
  radius: (typeof RADII)[number]
}

/** 円の中の1つの場所と、そこで起きた事故 */
export interface ReplaySpot {
  id: string
  /** 「大工町交差点」。1件だけの場所は名前を調べていないので「交差点」「道路」 */
  title: string
  latitude: number
  longitude: number
  /** 「町の事故が多い場所」にのっている場所。1件だけの場所は null */
  place: AccidentPlace | null
  records: readonly AccidentRecord[]
}

/** 地図の点1つ。hours は、いまの条件に合う事故の、時刻ごとの件数 */
export interface ReplayPoint extends Pick<ReplaySpot, 'id' | 'title' | 'latitude' | 'longitude'> {
  hours: number[]
}

export function parseReplayArea(params: URLSearchParams): ReplayArea | null {
  const coordinate = (key: string) => {
    const value = params.get(key)
    return value && /^\d{2,3}(?:\.\d{1,6})?$/.test(value) ? Number(value) : NaN
  }
  const latitude = coordinate('latitude')
  const longitude = coordinate('longitude')
  const radius = RADII.find(value => String(value) === params.get('radius'))
  if (!(latitude >= 20 && latitude <= 46 && longitude >= 122 && longitude <= 154 && radius)) return null
  return { latitude, longitude, radius }
}

/** 円の中で起きた道路の事故を、場所ごとにすべて返す。近くの事故をまとめた場所は、その中心が円の中にあるものを入れる */
export async function loadReplaySpots(index: AreaIndex, { latitude, longitude, radius }: ReplayArea): Promise<ReplaySpot[]> {
  const circle = { latitude, longitude, meters: radius }
  const [places, singles] = await Promise.all([placesAround(index, circle), singlesAround(index, circle)])
  return [
    ...places.map(place => ({
      id: place.id, title: placeTitle(place), latitude: place.latitude, longitude: place.longitude, place,
      records: Array.from(place.records, accidentOf),
    })),
    ...singles.map(({ bits, ...position }) => {
      const record = accidentOf(bits)
      return {
        id: `${Math.round(position.latitude * 1e5)}-${Math.round(position.longitude * 1e5)}`,
        title: record.intersection ? '交差点' : '道路', ...position, place: null, records: [record],
      }
    }),
  ]
}

/** 時間帯。区切りは「町の事故が多い場所」(TIME_SLOTS)と同じで、登校・下校は土日祝をのぞく */
export type Period = Exclude<TimeSlot, 'night'>
export const PERIODS: readonly { id: Period; name: string; range: string }[] = [
  { id: 'all', name: '全体', range: '全時間帯' },
  { id: 'morning', name: '登校', range: '平日7〜9時' },
  { id: 'afternoon', name: '下校', range: '平日14〜17時' },
  { id: 'evening', name: '夕方', range: '17〜19時' },
]

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const slotOf = (period: Period) => TIME_SLOTS.find(({ key }) => key === period)!
const involves = ({ pedestrian, bicycle }: AccidentRecord, participant: Participant) =>
  participant === 'all' || (participant === 'pedestrian' ? pedestrian : bicycle)

export function inPeriod(hour: number, period: Period) {
  return slotOf(period).includes({ hour, dayOff: false })
}

/** 土日祝をのぞいて数える時間帯か */
export function isWeekdayPeriod(period: Period) {
  return !HOURS.some(hour => slotOf(period).includes({ hour, dayOff: true }))
}

/** 条件に合う事故が起きた場所。hours には、条件に合う事故だけが入る */
export function replayPoints(spots: readonly ReplaySpot[], participant: Participant, period: Period): ReplayPoint[] {
  const slot = slotOf(period)
  return spots.flatMap(({ id, title, latitude, longitude, records }) => {
    const hours = Array<number>(24).fill(0)
    for (const record of records) if (involves(record, participant) && slot.includes(record)) hours[record.hour] += 1
    return hours.some(Boolean) ? [{ id, title, latitude, longitude, hours }] : []
  })
}

/** 棒グラフの24本。登校・下校を見ているときは、選んだ時間の外も平日だけで数える(1つのグラフに、平日とすべての日をまぜない) */
export function hourlyCounts(spots: readonly ReplaySpot[], participant: Participant, period: Period): number[] {
  const weekdays = isWeekdayPeriod(period)
  const counts = Array<number>(24).fill(0)
  for (const { records } of spots) {
    for (const record of records) if (involves(record, participant) && !(weekdays && record.dayOff)) counts[record.hour] += 1
  }
  return counts
}

/** 時間帯ごとの件数 */
export function periodTotals(spots: readonly ReplaySpot[], participant: Participant): Record<Period, number> {
  const matching = spots.flatMap(({ records }) => records.filter(record => involves(record, participant)))
  const count = (period: Period) => matching.filter(slotOf(period).includes).length
  return { all: count('all'), morning: count('morning'), afternoon: count('afternoon'), evening: count('evening') }
}

function distanceFrom(area: ReplayArea, point: ReplayPoint) {
  return metersBetween(area, point)
}

export function tourStops(points: readonly ReplayPoint[], area: ReplayArea) {
  return points.map(point => ({ point, count: total(point.hours), distance: distanceFrom(area, point) }))
    .sort((a, b) => b.count - a.count || a.distance - b.distance || a.point.id.localeCompare(b.point.id))
    .slice(0, 5).map(item => item.point)
}

export function positionLabel(area: ReplayArea, point: ReplayPoint) {
  const meters = Math.round(distanceFrom(area, point))
  if (meters < 10) return '中心付近'
  const east = (point.longitude - area.longitude) * Math.cos(area.latitude * Math.PI / 180)
  const north = point.latitude - area.latitude
  const index = (Math.round(Math.atan2(east, north) * 4 / Math.PI) + 8) % 8
  const direction = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][index]
  return `中心から${direction}へ約${meters.toLocaleString()}m`
}

/** 1件だけの場所の事故の説明。「2023年・平日の8時台・歩行者・雨」 */
export function accidentFacts({ year, hour, dayOff, pedestrian, bicycle, fatal, weather }: AccidentRecord) {
  return [`${year}年`, `${dayOff ? '土日祝' : '平日'}の${hour}時台`, pedestrian && '歩行者', bicycle && '自転車', fatal && '死亡事故', weather === 'rain' && '雨']
    .filter(Boolean).join('・')
}

export function hourCounts(points: readonly ReplayPoint[]) {
  const counts = Array<number>(24).fill(0)
  for (const point of points) point.hours.forEach((n, h) => { counts[h] += n })
  return counts
}

export function total(counts: readonly number[]) {
  return counts.reduce((sum, n) => sum + n, 0)
}

/**
 * 地図の点の縮尺(1 = そのまま)。点が多いと重なってかたまりに見えるので、点の面積の合計が円の2割におさまるように小さくする。
 * circle は画面での円の半径、size は元の点の半径(px)
 */
export function dotScale(dots: number, circle: number, size: number) {
  const fits = circle * Math.sqrt(0.2 / Math.max(dots, 1))
  return Math.max(0.3, Math.min(1, fits / size))
}

/** ヒートマップの濃さ。事故が多い所でも全面が同じ色にならず、差が見えるようにする。blur は1件がにじむ半径(px) */
export function heatIntensity(accidents: number, circle: number, blur: number) {
  const crowd = Math.max(accidents, 1) / (Math.PI * circle ** 2) * blur ** 2
  return Math.min(1.25, 3.1 / crowd)
}

/** 1日のうち、点がいちばん多い時間の点の数。再生中は時間が変わっても、点の縮尺を変えない */
export function mostDotsInAnHour(points: readonly ReplayPoint[]) {
  return Math.max(0, ...HOURS.map(hour => points.filter(({ hours }) => hours[hour] > 0).length))
}

/** 再生中だけ、該当地点がない時間を飛ばす。手動では24時間すべてを選べる。 */
export function nextHour(counts: readonly number[], hour: number | null) {
  for (let step = 1; step <= 24; step++) {
    const next = ((hour ?? -1) + step) % 24
    if (counts[next]) return next
  }
  return null
}
