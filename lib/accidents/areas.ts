// 市区町村の一覧(public/data/accidents/areas.json)と、町のさがし方。

import { ACCIDENT_PLACES_META, metersBetween, parsePlaceFile, parseSinglesFile, type AccidentPlace, type PlaceFile, type SingleAccident } from './places'

export interface Area {
  /** 都道府県は2桁、市区町村と政令指定都市は5桁(JIS) */
  code: string
  name: string
  total: number
  /** さがすときに比べる、名前とよみ(normalizeReading をかけたもの) */
  keys: { name: string; reading: string }
}

export interface Town extends Area {
  /** 事故のある範囲 [南, 西, 北, 東](町のファイルの場所と、1件だけの場所)。事故が1つもなければ null */
  bounds: readonly [number, number, number, number] | null
}

export interface AreaIndex {
  prefectures: readonly Area[]
  /** 政令指定都市(区をまとめた全体) */
  cities: readonly Area[]
  towns: readonly Town[]
}

/** 見る範囲。municipality には政令指定都市の番号(浜松市 = 22130 など)も入る。どちらも空なら全国 */
export interface AreaSelection {
  prefecture: string
  municipality: string
}

const FOLDER = '/data/accidents'
const CITY_CODES: ReadonlySet<string> = new Set(ACCIDENT_PLACES_META.cityCodes)

export const isWholeCity = (code: string): boolean => CITY_CODES.has(code)

export function placeFilePath({ prefecture, municipality }: AreaSelection): string {
  if (municipality) return `${FOLDER}/${isWholeCity(municipality) ? 'regions' : 'towns'}/${municipality}.json`
  return `${FOLDER}/regions/${prefecture || 'jp'}.json`
}

const BROKEN = '市区町村の一覧の形が違います'

function toArea(row: unknown): Area {
  const [code, name, kana, total] = Array.isArray(row) ? row : []
  if (typeof code !== 'string' || typeof name !== 'string' || typeof kana !== 'string' || typeof total !== 'number') throw new Error(BROKEN)
  return { code, name, total, keys: { name: normalizeReading(name), reading: normalizeReading(kana) } }
}

export function parseAreaIndex(value: unknown): AreaIndex {
  const { prefectures, cities, towns } = (value ?? {}) as Record<string, unknown>
  if (!Array.isArray(prefectures) || !Array.isArray(cities) || !Array.isArray(towns)) throw new Error(BROKEN)
  return {
    prefectures: prefectures.map(toArea),
    cities: cities.map(toArea),
    towns: towns.map((row: unknown): Town => {
      const bounds = Array.isArray(row) ? row[4] : null
      const isBounds = Array.isArray(bounds) && bounds.length === 4 && bounds.every((edge) => typeof edge === 'number')
      return { ...toArea(row), bounds: isBounds ? (bounds.map((edge: number) => edge / 1000) as unknown as Town['bounds']) : null }
    }),
  }
}

const cache = new Map<string, Promise<unknown>>()

/** 同じファイルは1度だけ読む。失敗したときは覚えておかず、次にもう一度読む */
function load<T>(path: string, parse: (value: unknown) => T): Promise<T> {
  const known = cache.get(path) as Promise<T> | undefined
  if (known) return known
  const loading = fetch(path).then(async (response) => {
    if (!response.ok) throw new Error(`事故が多い場所のデータを読み込めませんでした(${response.status})`)
    return parse(await response.json())
  })
  cache.set(path, loading)
  loading.catch(() => cache.delete(path))
  return loading
}

export const loadAreaIndex = (): Promise<AreaIndex> => load(`${FOLDER}/areas.json`, parseAreaIndex)
export const loadPlaceFile = (selection: AreaSelection): Promise<PlaceFile> => load(placeFilePath(selection), parsePlaceFile)
const loadSinglesFile = (town: string): Promise<SingleAccident[]> => load(`${FOLDER}/singles/${town}.json`, parseSinglesFile)

/** テストの間で、読んだファイルを持ち越さない */
export const forgetLoadedFiles = (): void => cache.clear()

export interface AreaOption {
  selection: AreaSelection
  name: string
  /** 「茨城県」。都道府県そのものなら空 */
  prefectureName: string
}

/** ひらがな・カタカナ・全角と、「茅ヶ崎」「茅ケ崎」の書き方のちがいをそろえる。入力と町の名前の両方にかけて比べる */
export function normalizeReading(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, '').replace(/[ァ-ヶ]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) - 0x60)).replace(/ゖ/g, 'け').replace(/ゕ/g, 'か').toLowerCase()
}

/** 0 = 名前の始まり / 1 = 読みの始まり / 2 = 途中に含む / null = 合わない */
function matchLevel(query: string, { keys: { name, reading } }: Area, prefectureKey: string): number | null {
  if (name.startsWith(query)) return 0
  if (reading.startsWith(query)) return 1
  if (name.includes(query) || (query.length >= 2 && reading.includes(query)) || `${prefectureKey}${name}`.startsWith(query)) return 2
  return null
}

/** 町の名前(漢字・ひらがな)でさがす。同じ合い方なら、短い名前・事故の多い(=大きい)町を先に出す */
export function searchAreas(index: AreaIndex, text: string, limit = 8): AreaOption[] {
  const query = normalizeReading(text)
  if (!query) return []
  const prefectures = new Map(index.prefectures.map((prefecture) => [prefecture.code, prefecture]))
  const municipalities = [...index.cities, ...index.towns].map((area) => {
    const prefecture = area.code.slice(0, 2)
    return { area, selection: { prefecture, municipality: area.code }, parent: prefectures.get(prefecture) }
  })
  const candidates = [...municipalities, ...index.prefectures.map((area) => ({ area, selection: { prefecture: area.code, municipality: '' }, parent: undefined }))]
  return candidates
    .flatMap(({ area, selection, parent }) => {
      const level = matchLevel(query, area, parent?.keys.name ?? '')
      return level === null ? [] : [{ area, selection, parent, level }]
    })
    .sort((a, b) => a.level - b.level || a.area.name.length - b.area.name.length || b.area.total - a.area.total)
    .slice(0, limit)
    .map(({ area, selection, parent }) => ({ selection, name: area.name, prefectureName: parent?.name ?? '' }))
}

export function areaName(index: AreaIndex | null, { prefecture, municipality }: AreaSelection): string {
  if (!prefecture) return '全国'
  if (!index) return ''
  if (!municipality) return index.prefectures.find(({ code }) => code === prefecture)?.name ?? ''
  return [...index.cities, ...index.towns].find(({ code }) => code === municipality)?.name ?? ''
}

export interface Point {
  latitude: number
  longitude: number
}

/** その地点から meters 以内に、事故の記録があるかもしれない市区町村 */
export function townsAround(index: AreaIndex, point: Point, meters: number): string[] {
  return index.towns
    .filter(({ bounds }) => {
      if (!bounds) return false
      const [south, west, north, east] = bounds
      const nearest = { latitude: Math.min(Math.max(point.latitude, south), north), longitude: Math.min(Math.max(point.longitude, west), east) }
      return metersBetween(point, nearest) <= meters
    })
    .map(({ code }) => code)
}

/** ある地点を中心にした円 */
export interface Circle extends Point {
  meters: number
}

/** 円の中の「事故が多い場所」。件数の多い順。となりの町と重なる場所は、どちらのファイルにも入っているので1つにする */
export async function placesAround(index: AreaIndex, circle: Circle): Promise<AccidentPlace[]> {
  const files = await Promise.all(townsAround(index, circle, circle.meters).map((code) => loadPlaceFile({ prefecture: code.slice(0, 2), municipality: code })))
  // 同じ場所なら、いつも出す方(事故が少ない町のファイル)を残す
  const places = new Map<string, AccidentPlace>()
  for (const place of files.flatMap((file) => file.places)) if (places.get(place.id)?.fatalOnly !== false) places.set(place.id, place)
  return [...places.values()].filter((place) => metersBetween(place, circle) <= circle.meters).sort((a, b) => b.records.length - a.records.length)
}

/** 円の中の、1件だけの場所の事故(町のファイルに入っていないもの)。placesAround と合わせると、円の中の道路の事故がすべてそろう */
export async function singlesAround(index: AreaIndex, circle: Circle): Promise<SingleAccident[]> {
  const files = await Promise.all(townsAround(index, circle, circle.meters).map(loadSinglesFile))
  return files.flat().filter((accident) => metersBetween(accident, circle) <= circle.meters)
}
