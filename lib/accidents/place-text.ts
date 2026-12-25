// 事故が多い場所の、名前と説明の言い方。

import { ACCIDENT_PLACES_META, TIME_SLOTS, type AccidentPlace, type AccidentRecord, type PlaceFilters, type PlaceKind } from './places'

const KIND_LABELS: Record<PlaceKind, string> = {
  road: '道路',
  intersection: '交差点',
  crossing: '踏切',
  open: '駐車場・広場など',
  bridge: '橋',
  tunnel: 'トンネル',
}
const DIRECTIONS = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'] as const
/** 名前がもう場所の種類で終わっているもの(「高田十字路」など)には「交差点」をつけない */
const ALREADY_A_PLACE = /(交差点|十字路|[三四五六七]差路|三[叉又]路|四つ角|四ツ角|ロータリー|踏切)$/
/** 目じるしの交差点がこれより近ければ、その交差点の一部として呼ぶ */
const BESIDE_METERS = 80

export function junctionLabel(name: string, kind: PlaceKind = 'intersection'): string {
  if (ALREADY_A_PLACE.test(name)) return name
  return `${name}${kind === 'crossing' ? '踏切' : '交差点'}`
}

/** 「約40m」「約150m」 */
export function roughMeters(meters: number): string {
  if (meters >= 950) return `約${(Math.round(meters / 100) / 10).toFixed(1)}km`
  const step = meters < 100 ? 10 : 50
  return `約${Math.max(step, Math.round(meters / step) * step)}m`
}

const hintLabel = ({ junction, direction, meters }: NonNullable<AccidentPlace['hint']>): string =>
  `${junctionLabel(junction)}の${DIRECTIONS[direction]} ${roughMeters(meters)}`

/** 目じるしの交差点で呼ぶ場所。町と同じ名前の交差点(「見川町交差点」)が近くにあるときも、「見川町の交差点」とまぎらわしいのでこちらにする */
const isBeside = ({ junction, hint, town }: AccidentPlace): boolean => junction === null && hint !== null && (hint.meters <= BESIDE_METERS || hint.junction === town)

/** 「大工町交差点」「瀬田交差点の北西 約40m」「酒門町の交差点」 */
export function placeTitle(place: AccidentPlace): string {
  if (place.junction) return junctionLabel(place.junction, place.kind)
  if (place.hint && isBeside(place)) return hintLabel(place.hint)
  return `${place.town || place.area.name}の${KIND_LABELS[place.kind]}`
}

export function routeLabel(route: number): string {
  return route === 0 ? '' : `国道${Math.floor(route / 10)}号${route % 10 > 0 ? 'バイパス' : ''}`
}

/** 名前の下に出す、場所の手がかり。homeCode は、いま見ている市区町村(同じなら市区町村の名前を省く) */
export function placeSubtitle(place: AccidentPlace, homeCode: string | null = null): string {
  const named = place.junction !== null || isBeside(place)
  const area = place.area.code === homeCode ? '' : place.area.name
  const where = named && place.town ? `${area}${place.town}` : area
  const hint = place.hint && !isBeside(place) ? hintLabel(place.hint) : ''
  return [where, routeLabel(place.route), hint].filter(Boolean).join('・')
}

/** 「杉並区との境」。どの町の一覧で見ても、場所のある側から見たとなりの市区町村を書く */
export function borderLabel({ borders }: AccidentPlace): string {
  return borders.length > 0 ? `${borders.map(({ name }) => name).join('・')}との境` : ''
}

/** 選んでいる条件。何も選んでいなければ空 */
export function conditionLabels({ participant, time, period, fatalOnly }: PlaceFilters): string[] {
  return [
    participant === 'pedestrian' ? '歩行者' : participant === 'bicycle' ? '自転車' : '',
    time === 'all' ? '' : TIME_SLOTS.find(({ key }) => key === time)?.hours ?? '',
    period === 'recent' ? `${ACCIDENT_PLACES_META.recentFrom}〜${ACCIDENT_PLACES_META.lastYear}年` : '',
    fatalOnly ? '死亡事故' : '',
  ].filter(Boolean)
}

/** 一覧の見出し。いちばん多い場所でも1件なら、「多い」とは言わない */
export function listHeadline(area: string, { participant, fatalOnly }: PlaceFilters, most: number): string {
  const who = participant === 'pedestrian' ? '歩行者の' : participant === 'bicycle' ? '自転車の' : ''
  return `${area}で${who}${fatalOnly ? '死亡事故' : '事故'}が${most === 1 ? '起きた' : '多い'}場所`
}

export const countText = (count: number): string => `${count.toLocaleString('ja-JP')}件`

export interface PlaceStats {
  total: number
  pedestrian: number
  bicycle: number
  fatal: number
  dark: number
  rain: number
  weekday: number
  signal: number
  /** 平日の、登校・下校の時間 */
  school: number
  byHour: readonly number[]
  byYear: readonly { year: number; count: number }[]
}

export function placeStats(records: readonly AccidentRecord[], years: readonly number[]): PlaceStats {
  const count = (test: (record: AccidentRecord) => boolean) => records.filter(test).length
  const schoolTimes = TIME_SLOTS.filter(({ key }) => key === 'morning' || key === 'afternoon')
  return {
    total: records.length,
    pedestrian: count(({ pedestrian }) => pedestrian),
    bicycle: count(({ bicycle }) => bicycle),
    fatal: count(({ fatal }) => fatal),
    dark: count(({ dark }) => dark),
    rain: count(({ weather }) => weather === 'rain'),
    weekday: count(({ dayOff }) => !dayOff),
    signal: count(({ signal }) => signal),
    school: count((record) => schoolTimes.some(({ includes }) => includes(record))),
    byHour: Array.from({ length: 24 }, (_, hour) => count((record) => record.hour === hour)),
    byYear: years.map((year) => ({ year, count: count((record) => record.year === year) })),
  }
}

/**
 * 歩くときのヒント(多くても2つ)。事故の原因を決めつけず、件数から言えることと、いつでも役に立つ動作だけを書く。
 * stats は、画面の条件で絞る前の、その場所のすべての事故。件数が少ない場所では、偶然の偏りを「多い」と言わない。
 * filtered なら、カードの内訳(絞ったあとの件数)と数が違うので、何の件数かを書く。
 */
export function walkingTips(place: AccidentPlace, stats: PlaceStats, filtered = false): string[] {
  const whole = filtered ? 'この場所のすべての事故では、' : ''
  const tips: string[] = []
  const enough = stats.total >= 5
  if (enough && stats.dark * 5 >= stats.total * 2) tips.push(`${whole}暗い時間の事故が${stats.dark}件あります。明るい色の服や反射材をつけましょう。`)
  if (enough && stats.rain >= 3 && stats.rain * 4 >= stats.total) tips.push(`${whole}雨の日の事故が${stats.rain}件あります。かさで前が見えにくいので、いつもよりゆっくり歩きましょう。`)
  if (stats.bicycle >= 3 && stats.bicycle * 3 >= stats.total) tips.push('自転車は、かどの手前で止まり、左右を見てから進みましょう。')
  // 信号のある事故が1件も記録されていない交差点に、「青信号」と言わない
  if (place.kind === 'intersection') tips.push(stats.signal > 0 ? '青信号でも、曲がってくる車が止まったのを見てからわたりましょう。' : '車が止まったのを見て、運転する人と目が合ってからわたりましょう。')
  if (place.kind === 'open') tips.push('駐車場では手をつなぎ、バックしてくる車に気をつけましょう。')
  if (place.kind === 'crossing') tips.push('遮断機が下りはじめたら、入らずに待ちましょう。')
  tips.push('道をわたる前に止まって、右・左・もう一度右を見ましょう。')
  return tips.slice(0, 2)
}
