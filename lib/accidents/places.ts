// 「町の交通事故が多い場所」(/accidents)のデータの読み取りと、条件ごとの順位。
// ファイルは scripts/accidents/places/build.py が警察庁の本票から作る(public/data/accidents)。

import meta from '@/lib/data/accident-places.json'

export const ACCIDENT_PLACES_META = meta

export type Participant = 'all' | 'pedestrian' | 'bicycle'
export type TimeSlot = 'all' | 'morning' | 'afternoon' | 'evening' | 'night'
export type Period = 'all' | 'recent'
export type PlaceScope = 'all' | 'intersection' | 'road'

export interface PlaceFilters {
  participant: Participant
  time: TimeSlot
  period: Period
  fatalOnly: boolean
  scope: PlaceScope
}

export const DEFAULT_FILTERS: PlaceFilters = Object.freeze({ participant: 'all', time: 'all', period: 'all', fatalOnly: false, scope: 'all' })

type When = Pick<AccidentRecord, 'hour' | 'dayOff'>

/** 時間の区切り。登校・下校は、土日祝をのぞく。build.py の TIMES と同じ(全国・都道府県の一覧は、この区切りの上位だけを持っている) */
export const TIME_SLOTS: readonly { key: TimeSlot; label: string; hours: string; includes: (when: When) => boolean }[] = [
  { key: 'all', label: '1日', hours: 'すべての時間', includes: () => true },
  { key: 'morning', label: '登校', hours: '平日の朝7〜8時台', includes: ({ hour, dayOff }) => !dayOff && (hour === 7 || hour === 8) },
  { key: 'afternoon', label: '下校', hours: '平日の午後2〜4時台', includes: ({ hour, dayOff }) => !dayOff && hour >= 14 && hour <= 16 },
  { key: 'evening', label: '夕方', hours: '夕方5〜6時台', includes: ({ hour }) => hour === 17 || hour === 18 },
  { key: 'night', label: '夜', hours: '夜7時〜朝4時台', includes: ({ hour }) => hour >= 19 || hour <= 4 },
]

/** 土日祝をのぞいて数える時間の区切りか */
export function countsWeekdaysOnly(time: TimeSlot): boolean {
  const slot = TIME_SLOTS.find(({ key }) => key === time)
  return slot !== undefined && !Array.from({ length: 24 }, (_, hour) => hour).some((hour) => slot.includes({ hour, dayOff: true }))
}

export const PLACE_KINDS = ['road', 'intersection', 'crossing', 'open', 'bridge', 'tunnel'] as const
export type PlaceKind = (typeof PLACE_KINDS)[number]

export interface AreaName {
  code: string
  name: string
}

export interface AccidentPlace {
  /** 中心の位置(緯度・経度 × 10^5)。共有のリンクにも使う */
  id: string
  latitude: number
  longitude: number
  kind: PlaceKind
  /** 国道の番号 × 10(バイパスは +1)。国道でなければ 0 */
  route: number
  area: AreaName
  town: string
  /** その場所の交差点名・踏切名 */
  junction: string | null
  /** 目じるしの交差点と、そこから見た向き(0 = 北、時計回りに 0〜7) */
  hint: { junction: string; direction: number; meters: number } | null
  /** 半径の円がかかっている、となりの市区町村 */
  borders: readonly AreaName[]
  /** 事故1件ごとの条件(accidentOf で読む) */
  records: Uint32Array
  /** 1件だけの場所で、「死亡事故だけ」を選んだときにだけ出すもの(事故が少ない町では、いつも出すので false) */
  fatalOnly: boolean
  /** この場所をのせている町のファイル。リンクを送るときは、この町で開く(となりの町のファイルにだけ、いつも出すことがある) */
  listedIn: string
}

export interface AreaSummary extends AreaName {
  total: number
  pedestrian: number
  bicycle: number
  fatal: number
  highway: number
  unknown: number
}

export interface PlaceFile {
  summary: AreaSummary
  /** 上位だけの一覧か(全国・都道府県・政令指定都市) */
  topOnly: boolean
  /** 事故が少ない町か(2件以上の場所が少ないので、1件だけの場所も入っている) */
  includesSingles: boolean
  places: readonly AccidentPlace[]
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const DIGIT = new Map([...ALPHABET].map((letter, value) => [letter, value]))

/** text の at 文字めから length 文字を、1つの数として読む(1文字 = 6ビット) */
function readNumber(text: string, at: number, length: number): number {
  let value = 0
  for (let index = at; index < at + length; index += 1) {
    const digit = DIGIT.get(text[index])
    if (digit === undefined) throw new Error('事故の記録に使えない文字があります')
    value = value * 64 + digit
  }
  return value
}

/** 4文字 = 1件。build.py の record_bits と同じ並び */
export function decodeRecords(text: string): Uint32Array {
  if (text.length % 4 !== 0) throw new Error('事故の記録の長さが違います')
  return Uint32Array.from({ length: text.length / 4 }, (_, index) => readNumber(text, index * 4, 4))
}

export const ACCIDENT_TYPES = ['person', 'vehicles', 'single', 'train'] as const
export type AccidentType = (typeof ACCIDENT_TYPES)[number]
export type Weather = 'dry' | 'rain' | 'snow' | 'fog'
const WEATHERS: readonly Weather[] = ['dry', 'rain', 'snow', 'fog']

export interface AccidentRecord {
  year: number
  hour: number
  pedestrian: boolean
  bicycle: boolean
  fatal: boolean
  type: AccidentType
  dark: boolean
  weather: Weather
  signal: boolean
  /** 交差点と、そのすぐ近く */
  intersection: boolean
  dayOff: boolean
}

export function accidentOf(bits: number): AccidentRecord {
  const at = (shift: number, mask = 1) => (bits >>> shift) & mask
  return {
    year: meta.firstYear + at(18, 7),
    hour: at(13, 31),
    pedestrian: at(12) === 1,
    bicycle: at(11) === 1,
    fatal: at(10) === 1,
    type: ACCIDENT_TYPES[at(8, 3)],
    dark: at(7) === 1,
    weather: WEATHERS[at(5, 3)],
    signal: at(4) === 1,
    intersection: at(3) === 1,
    dayOff: at(0) === 1,
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const isNames = (value: unknown): value is string[] => Array.isArray(value) && value.every((name) => typeof name === 'string')
const isArea = (value: unknown): value is [string, string] => Array.isArray(value) && typeof value[0] === 'string' && typeof value[1] === 'string'

const BROKEN = '事故が多い場所のデータの形が違います'

/** ファイルを読む。形が違うときは例外にして、画面で「読み込めませんでした」を出す */
export function parsePlaceFile(value: unknown): PlaceFile {
  if (!isRecord(value) || typeof value.code !== 'string' || typeof value.name !== 'string') throw new Error(BROKEN)
  const { total, walk, bike, fatal, highway, unknown, spots, towns, junctions, areas, places } = value
  if (![total, walk, bike, fatal, highway, unknown].every(isCount) || !isNames(towns) || !isNames(junctions)) throw new Error(BROKEN)
  if (!Array.isArray(areas) || !areas.every(isArea) || !Array.isArray(places)) throw new Error(BROKEN)
  const areaNames: AreaName[] = areas.map(([code, name]) => ({ code, name }))
  const includesSingles = value.few === 1
  return {
    summary: {
      code: value.code, name: value.name, total: total as number, pedestrian: walk as number, bicycle: bike as number,
      fatal: fatal as number, highway: highway as number, unknown: unknown as number,
    },
    topOnly: isCount(spots),
    includesSingles,
    places: places.map((row: unknown): AccidentPlace => {
      if (!Array.isArray(row) || row.length !== 10) throw new Error(BROKEN)
      const [latitude, longitude, kind, route, area, town, junction, hint, borders, codes] = row as [number, number, number, number, number, number, number, [number, number, number] | 0, number[], string]
      if (!isCount(latitude) || !isCount(longitude) || !PLACE_KINDS[kind] || !isCount(route) || !areaNames[area] || typeof codes !== 'string') throw new Error(BROKEN)
      const records = decodeRecords(codes)
      return {
        id: `${latitude}-${longitude}`,
        latitude: latitude / 1e5,
        longitude: longitude / 1e5,
        kind: PLACE_KINDS[kind],
        route,
        area: areaNames[area],
        town: towns[town] ?? '',
        junction: junctions[junction] ?? null,
        hint: hint ? { junction: junctions[hint[0]], direction: hint[1], meters: hint[2] } : null,
        borders: borders.map((index) => areaNames[index]),
        records,
        fatalOnly: records.length === 1 && !includesSingles,
        listedIn: isCount(spots) ? areaNames[area].code : String(value.code),
      }
    }),
  }
}

/** 町のファイルに入っていない、1件だけの場所の事故。名前は調べていない */
export interface SingleAccident {
  latitude: number
  longitude: number
  /** 事故の条件(accidentOf で読む) */
  bits: number
}

const SINGLE_LENGTH = 10

/** 1件 = 10文字(町の南の端からの差3・西の端からの差3・事故の条件4)。build.py の singles_file と同じ並び */
export function parseSinglesFile(value: unknown): SingleAccident[] {
  if (!isRecord(value) || !isCount(value.south) || !isCount(value.west) || typeof value.spots !== 'string' || value.spots.length % SINGLE_LENGTH !== 0) throw new Error(BROKEN)
  const { south, west, spots } = value
  return Array.from({ length: spots.length / SINGLE_LENGTH }, (_, index) => {
    const at = index * SINGLE_LENGTH
    return { latitude: (south + readNumber(spots, at, 3)) / 1e5, longitude: (west + readNumber(spots, at + 3, 3)) / 1e5, bits: readNumber(spots, at + 6, 4) }
  })
}

/** 条件に合う事故だけを数えるための判定を作る */
function recordMatcher({ participant, time, period, fatalOnly }: PlaceFilters): (record: AccidentRecord) => boolean {
  const slot = TIME_SLOTS.find(({ key }) => key === time) ?? TIME_SLOTS[0]
  return (record) =>
    (participant === 'all' || (participant === 'pedestrian' ? record.pedestrian : record.bicycle)) &&
    slot.includes(record) &&
    (period === 'all' || record.year >= meta.recentFrom) &&
    (!fatalOnly || record.fatal)
}

export function matchingRecords(place: AccidentPlace, filters: PlaceFilters): AccidentRecord[] {
  return Array.from(place.records, accidentOf).filter(recordMatcher(filters))
}

export interface RankedPlace {
  place: AccidentPlace
  /** 条件に合う事故の件数 */
  count: number
  /** 一覧と地図の番号(1から。同じ件数でも続きの番号) */
  number: number
}

/** 条件に合う事故の多い順。同じ件数なら、条件をつけない件数の多い順(ファイルの並び順) */
export function rankPlaces(places: readonly AccidentPlace[], filters: PlaceFilters): RankedPlace[] {
  const matches = recordMatcher(filters)
  return places
    .filter(({ kind, fatalOnly }) => (filters.fatalOnly || !fatalOnly) && (filters.scope === 'all' || (kind === 'intersection') === (filters.scope === 'intersection')))
    .map((place) => ({ place, count: place.records.reduce((count, bits) => count + (matches(accidentOf(bits)) ? 1 : 0), 0) }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count || b.place.records.length - a.place.records.length)
    .map((ranked, index) => ({ ...ranked, number: index + 1 }))
}

/** 緯度・経度の2点の間の距離(m)。数kmまでの近い場所に使う */
export function metersBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const middle = ((a.latitude + b.latitude) / 2) * (Math.PI / 180)
  return Math.hypot((a.latitude - b.latitude) * 110_950, (a.longitude - b.longitude) * 111_320 * Math.cos(middle))
}
