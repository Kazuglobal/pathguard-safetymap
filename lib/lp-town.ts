// 紹介HP「うちの町は、何時が多い？」の数字と言い方。
// 件数は scripts/lp/build-town-hours.py が警察庁の本票から作る(全国はこのファイル、都道府県ごとは public/data/lp/town-hours)。

import data from "./data/lp-town-hours.json"
import type { GeoPoint } from "./sun"
import type { LpTownSelection } from "./user-region"

export type Traveler = "walk" | "bike"
/** 0時台から23時台までの件数 */
export type HourCounts = readonly number[]
export type TravelerCounts = Record<Traveler, HourCounts>

export interface TownHours extends TravelerCounts {
  code: string
  name: string
}

export interface PrefectureHours extends TravelerCounts {
  code: string
  name: string
  towns: readonly TownHours[]
}

export const TOWN_YEARS = { first: data.firstYear, last: data.lastYear, count: data.lastYear - data.firstYear + 1 } as const
export const NATIONAL_HOURS: TravelerCounts = { walk: data.walk, bike: data.bike }
export const TOWN_PREFECTURES: readonly { code: string; name: string }[] = data.prefectures.map(([code, name]) => ({ code, name }))

/**
 * これより少ない町では、「いちばん多い2時間」が偶然で決まりやすいので、都道府県ぜんたいで言う。
 * 全国と同じ時刻の分布から引く計算では、本当に多い2時間と重ならない割合は 200件で約6%、100件で約19%、30件で約48%。
 */
export const MIN_CLAIM_COUNT = 200
/** これより少ない町は、グラフも都道府県ぜんたいを見せる */
export const MIN_CHART_COUNT = 30
/** 区の再編で新しい番号へ振り分けられない市。事故マップへは都道府県で開く(scripts/lp/build-town-hours.py) */
const CITY_WITHOUT_MAP = new Set(["22130"])

export const sum = (counts: HourCounts): number => counts.reduce((total, count) => total + count, 0)

/** 「26,151件」。見る人のブラウザーの言語で区切りが変わらないようにする */
export const countText = (count: number): string => `${count.toLocaleString("ja-JP")}件`

/** 子どもが外を歩くことの多い時間(目安) */
export const CHILD_HOURS = [
  { key: "go", label: "登校", from: 7, to: 8, note: "学校へ向かう時間です。" },
  { key: "back", label: "下校", from: 14, to: 16, note: "学校から帰る時間です。" },
  { key: "late", label: "学童・習いごと", short: "学童", from: 17, to: 18, note: "学童や習いごとから帰る時間です。" },
] as const

export const childHourAt = (hour: number) => CHILD_HOURS.find(({ from, to }) => hour >= from && hour <= to)

/** 子どもが外を歩くことの多い時間に起きた割合(%) */
export function childHoursPercent(counts: HourCounts): number {
  const total = sum(counts)
  if (total === 0) return 0
  return Math.round((sum(counts.filter((_, hour) => childHourAt(hour) !== undefined)) / total) * 100)
}

const partOfDay = (hour: number): string => {
  if (hour < 4) return "深夜"
  if (hour < 6) return "明け方"
  if (hour < 11) return "朝"
  if (hour < 14) return "昼"
  if (hour < 16) return "午後"
  if (hour < 19) return "夕方"
  return "夜"
}
const onClock = (hour: number) => (hour > 12 ? hour - 12 : hour)

/** 「夕方5時台」 */
export const hourName = (hour: number): string => `${partOfDay(hour)}${onClock(hour)}時台`

/** いちばん多い、続いた2時間の始まり。同じ件数なら、1時間あたりの山が高い方 */
export function busiestPair(counts: HourCounts): number {
  let best = 0
  for (let hour = 1; hour < 23; hour += 1) {
    const pair = counts[hour] + counts[hour + 1]
    const most = counts[best] + counts[best + 1]
    if (pair > most || (pair === most && Math.max(counts[hour], counts[hour + 1]) > Math.max(counts[best], counts[best + 1]))) best = hour
  }
  return best
}

/** 「夕方5〜6時台」「夕方6〜夜7時台」 */
export function pairName(start: number): string {
  const end = start + 1
  const next = partOfDay(start) === partOfDay(end) ? "" : partOfDay(end)
  return `${partOfDay(start)}${onClock(start)}〜${next}${onClock(end)}時台`
}

/** 2時間のうち、件数の多い方の時刻 */
export const higherHour = (counts: HourCounts, start: number): number => (counts[start + 1] > counts[start] ? start + 1 : start)

const isCounts = (value: unknown): value is number[] =>
  Array.isArray(value) && value.length === 24 && value.every((count) => Number.isInteger(count) && count >= 0)

/** 都道府県のファイルを読む。形が違うときは例外にして、画面で「読み込めませんでした」を出す */
export function parsePrefectureHours(code: string, value: unknown): PrefectureHours {
  const file = value as { name?: unknown; walk?: unknown; bike?: unknown; towns?: unknown }
  if (typeof file?.name !== "string" || !isCounts(file.walk) || !isCounts(file.bike) || !Array.isArray(file.towns)) {
    throw new Error("市区町村の件数の形が違います")
  }
  const towns = file.towns.map((row: unknown): TownHours => {
    const [town, name, walk, bike] = Array.isArray(row) ? row : []
    if (typeof town !== "string" || typeof name !== "string" || !isCounts(walk) || !isCounts(bike)) {
      throw new Error("市区町村の件数の形が違います")
    }
    return { code: town, name, walk, bike }
  })
  return { code, name: file.name, walk: file.walk, bike: file.bike, towns }
}

export async function fetchPrefectureHours(code: string, signal?: AbortSignal): Promise<PrefectureHours> {
  const response = await fetch(`/data/lp/town-hours/${code}.json`, { signal })
  if (!response.ok) throw new Error(`市区町村の件数を読み込めませんでした(${response.status})`)
  return parsePrefectureHours(code, await response.json())
}

export interface TownView {
  /** グラフと表に出している範囲と件数 */
  place: string
  counts: HourCounts
  table: TravelerCounts
  /** 「いちばん多いのは」と言っている範囲。件数の少ない町では、都道府県ぜんたい */
  claim: { place: string; counts: HourCounts; start: number }
  /** 選んだ町の件数が少ないとき。onChart は、グラフにはその町の件数を出しているか */
  few: { name: string; total: number; onChart: boolean } | null
}

/** 選んだ町で見せる件数と、言ってよいこと */
export function townView(region: LpTownSelection, prefecture: PrefectureHours | null, traveler: Traveler): TownView {
  const claimOf = (place: string, counts: HourCounts) => ({ place, counts, start: busiestPair(counts) })
  if (!region.prefecture || !prefecture) {
    const counts = NATIONAL_HOURS[traveler]
    return { place: "全国", counts, table: NATIONAL_HOURS, claim: claimOf("全国", counts), few: null }
  }
  const whole = { place: prefecture.name, counts: prefecture[traveler], table: prefecture, claim: claimOf(prefecture.name, prefecture[traveler]) }
  const town = prefecture.code === region.prefecture ? prefecture.towns.find(({ code }) => code === region.town) : undefined
  if (!town) return { ...whole, few: null }
  const total = sum(town[traveler])
  const own = { place: town.name, counts: town[traveler], table: town }
  if (total >= MIN_CLAIM_COUNT) return { ...own, claim: claimOf(town.name, town[traveler]), few: null }
  if (total >= MIN_CHART_COUNT) return { ...own, claim: whole.claim, few: { name: town.name, total, onChart: true } }
  return { ...whole, few: { name: town.name, total, onChart: false } }
}

/** 事故マップを開く場所の名前。町を選ぶ前は null */
export function accidentMapPlace(region: LpTownSelection, prefecture: PrefectureHours | null): string | null {
  const name = TOWN_PREFECTURES.find(({ code }) => code === region.prefecture)?.name ?? null
  if (!name || !region.town || CITY_WITHOUT_MAP.has(region.town) || prefecture?.code !== region.prefecture) return name
  return prefecture.towns.find(({ code }) => code === region.town)?.name ?? name
}

/** 登録なしで見られる事故マップ(/accidents)を、その町で開く URL */
export function accidentMapUrl(prefecture: string, town: string, traveler: Traveler): string {
  const params = new URLSearchParams()
  if (prefecture) params.set("prefecture", prefecture)
  if (prefecture && town && !CITY_WITHOUT_MAP.has(town)) params.set("municipality", town)
  params.set("participant", traveler === "walk" ? "pedestrian" : "bicycle")
  return `/accidents?${params}`
}

/** 都道府県庁のある市の位置(日の出・日の入りの計算に使う) */
const CAPITALS: Record<string, readonly [latitude: number, longitude: number]> = {
  "01": [43.064, 141.347], "02": [40.824, 140.74], "03": [39.704, 141.153], "04": [38.268, 140.869], "05": [39.719, 140.102],
  "06": [38.24, 140.363], "07": [37.75, 140.468], "08": [36.342, 140.447], "09": [36.566, 139.884], "10": [36.391, 139.06],
  "11": [35.857, 139.649], "12": [35.605, 140.123], "13": [35.69, 139.692], "14": [35.448, 139.643], "15": [37.902, 139.023],
  "16": [36.695, 137.211], "17": [36.595, 136.626], "18": [36.065, 136.222], "19": [35.664, 138.568], "20": [36.651, 138.181],
  "21": [35.391, 136.722], "22": [34.977, 138.383], "23": [35.18, 136.907], "24": [34.73, 136.509], "25": [35.004, 135.868],
  "26": [35.021, 135.756], "27": [34.686, 135.52], "28": [34.691, 135.183], "29": [34.685, 135.833], "30": [34.226, 135.168],
  "31": [35.504, 134.238], "32": [35.472, 133.051], "33": [34.662, 133.935], "34": [34.397, 132.46], "35": [34.186, 131.471],
  "36": [34.066, 134.559], "37": [34.34, 134.043], "38": [33.842, 132.766], "39": [33.56, 133.531], "40": [33.607, 130.418],
  "41": [33.249, 130.299], "42": [32.75, 129.878], "43": [32.79, 130.742], "44": [33.238, 131.613], "45": [31.911, 131.424],
  "46": [31.56, 130.558], "47": [26.212, 127.681],
}
const TOKYO = "13"

export function capitalOf(prefecture: string): GeoPoint {
  const [latitude, longitude] = CAPITALS[prefecture] ?? CAPITALS[TOKYO]
  return { latitude, longitude }
}
