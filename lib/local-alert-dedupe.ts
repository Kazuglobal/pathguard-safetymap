// AI が3時間ごとに集める声かけ・不審者の情報から、すでに保存した事案と同じものを見分ける。
//
// 同じ事案でも、集めるたびに市の名前の細かさ(「名古屋市」と「名古屋市千種区」)・発生時刻・文の書き方が変わる。
// 表の一意の条件(県・市・時刻)だけでは防げず、同じ事案が何度も保存され、そのたびに全員へ通知していた。
// まとめすぎると新しい事案が誰にも知らされないので、食い違いが1つでもあれば別の事案、迷うときも別の事案として残す。

export interface ComparableAlert {
  prefecture: string
  city: string | null
  category: string
  description: string
  source_url: string | null
  /** ISO 8601 */
  occurred_at: string
}

export interface StoredAlert extends ComparableAlert { id: string }

export interface AlertPlan<T> {
  /** 新しい事案。保存して知らせる */
  fresh: T[]
  /** 保存済みの事案に、足りなかった区の名前・出典・くわしい説明を書き足すもの。知らせ直しはしない */
  completions: StoredAlert[]
  /** 同じ事案と判断して保存しないもの。何とまとめたかを記録に残すため */
  duplicates: { of: string; alert: T }[]
}

/** 同じ事案とみなしてよい、発生時刻の差。時刻が分からない事案には、集めた時刻が入る(3時間ごとに変わる) */
export const DUPLICATE_WINDOW_MS = 36 * 60 * 60 * 1000

/**
 * 同じ事案と決めるのに要る手がかり。文(likeness=似ている割合、pairs=重なる2文字の組の数)か、
 * 「」の中のかけられた言葉(words=似ている割合、length=文字数)の、どちらかがそろえばよい。
 *
 * 時刻が違うときは、「帰宅途中の女子生徒が男に声をかけられた」ほどの決まり文句や、「どこ行くの」ほどの短い言葉では決めない。
 * 値は本番の318件で決めた。別々の県の事案を同じ市に置き換えた4万6千組で、時刻が違うのにまとめたものは0組
 */
const NEEDED = {
  sameMinute: { likeness: 0.55, pairs: 12, words: 0.5, length: 2 },
  /** 「16時ごろ」どうしのように、ちょうどの時刻で同じ */
  sameHour: { likeness: 0.62, pairs: 16, words: 0.9, length: 2 },
  /** 時刻が違う、または片方の市が分からない */
  otherwise: { likeness: 0.75, pairs: 28, words: 0.9, length: 8 },
} as const
/** かけられた言葉がこれより似ていなければ、別の事案 */
const DIFFERENT_WORDS = 0.2

const clean = (text: string): string => text.normalize('NFKC').replace(/\s+/g, '')
const lettersOnly = (text: string): string => text.replace(/[^\p{L}\p{N}]/gu, '')
const pairsOf = (text: string): Set<string> => new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_, index) => text.slice(index, index + 2)))

/** 短い方の文が、もう一方にどれだけ含まれるか。くわしい文と、短くまとめた文を比べるため */
function overlap(a: string, b: string): { pairs: number; likeness: number } {
  const [left, right] = [pairsOf(a), pairsOf(b)]
  const pairs = [...left].filter((pair) => right.has(pair)).length
  return { pairs, likeness: pairs / Math.max(1, Math.min(left.size, right.size)) }
}

// ---- 場所 ----

/** 「勇払郡むかわ町」→「むかわ町」。郡山市・小郡市のような市の名前はそのまま */
const cityName = (city: string | null): string => clean(city ?? '').replace(/^.{1,5}郡(?=.+[町村]$)/, '')

/** 市と、その市の区か。「名古屋市」と「名古屋市千種区」 */
const isWardOf = (ward: string, city: string): boolean => city.endsWith('市') && ward.length > city.length && ward.startsWith(city)

/** 市の名前の欄に区がなくても、文から区と町を読む。「横浜市」+「横浜市緑区中山6丁目の路上で」→ 横浜市緑区・中山 */
function placeOf({ city, description }: ComparableAlert): { city: string; town: string } {
  const name = cityName(city)
  const text = clean(description)
  const known = [name, name.split('市').at(-1) ?? ''].find((part) => part && text.includes(part)) ?? ''
  const rest = known ? text.slice(text.indexOf(known) + known.length) : text
  const ward = name.endsWith('市') ? rest.match(/^[^、。市区]{1,4}区/)?.[0] ?? '' : ''
  const town = known || ward ? rest.slice(ward.length).match(/^(?![がをにでのはもとや内])([\p{L}ー]{1,10}?)(?:\d*丁目|\d|地内|付近|周辺|[のでに])/u)?.[1] ?? '' : ''
  return { city: name + ward, town }
}

function comparePlace(a: ComparableAlert, b: ComparableAlert): 'same' | 'unknown' | 'different' {
  const [left, right] = [placeOf(a), placeOf(b)]
  if (left.town && right.town && !left.town.includes(right.town) && !right.town.includes(left.town)) return 'different'
  if (!left.city || !right.city) return 'unknown'
  return left.city === right.city || isWardOf(left.city, right.city) || isWardOf(right.city, left.city) ? 'same' : 'different'
}

// ---- 被害にあった子・かけられた言葉・文 ----

const STAGES: readonly [string, RegExp][] = [['園', /園児|幼児|未就学/], ['小', /小学|小中|児童|[男女]児/], ['中', /中学/], ['高', /高校|高生/]]
const GENDERS: readonly [string, RegExp][] = [['女', /女児|女子|女の子/], ['男', /男児|男子|男の子/]]
const named = (text: string, groups: typeof STAGES): string[] => groups.filter(([, pattern]) => pattern.test(text)).map(([name]) => name)
/** 「生徒」だけなら、中学生か高校生 */
const stages = (text: string): string[] => {
  const found = named(text, STAGES)
  return found.length === 0 && text.includes('生徒') ? ['中', '高'] : found
}
const disjoint = (a: readonly string[], b: readonly string[]): boolean => a.length > 0 && b.length > 0 && !a.some((item) => b.includes(item))
/** 学校の段階か性別が食い違うか。どちらかに書かれていなければ、食い違いとはみなさない */
const isDifferentVictim = (a: string, b: string): boolean => disjoint(stages(a), stages(b)) || disjoint(named(a, GENDERS), named(b, GENDERS))

const quotes = (text: string): string[] => [...text.matchAll(/「([^」]+)」/g)].map((match) => lettersOnly(match[1])).filter((words) => words.length >= 2)

/** いちばん似ている言葉の組の、似ている割合と長さ。どちらかに言葉がなければ null */
function compareWords(a: string, b: string): { likeness: number; length: number } | null {
  const matches = quotes(a).flatMap((one) => quotes(b).map((other) => ({ likeness: one === other ? 1 : overlap(one, other).likeness, length: Math.min(one.length, other.length) })))
  return matches.sort((x, y) => y.likeness - x.likeness || y.length - x.length)[0] ?? null
}

/** どの事案にも出てくる言い回しや日時・場所を除いて、その事案の中身だけを残す */
const NOISE = [
  /\d{4}年|\d{1,2}月\d{1,2}日|(?:午前|午後)?\d{1,2}時(?:\d{1,2}分)?(?:ごろ|ころ|頃)?/g,
  /[^。、]{0,12}[都道府県市区町村](?=[^。、]{0,14}(?:丁目|地内|付近|路上|公園|駅))/g,
  /事案|事件|被害|発生|通報|警察(?:署)?|注意|呼び?かけ(?:て|られて)?い(?:る|ます)|という|ものです?|しました|します|しています?|されました|される|された|があった|がありました|あった/g,
]
const essence = (alert: ComparableAlert): string => {
  const places = [clean(alert.prefecture), clean(alert.city ?? ''), cityName(alert.city)].filter(Boolean)
  const text = places.reduce((left, place) => left.split(place).join(''), clean(alert.description))
  return lettersOnly(NOISE.reduce((left, pattern) => left.replace(pattern, ''), text))
}

// ---- 判定 ----

/** 分まで分かっている時刻か。「16時ごろ」や、時刻が分からず集めた時刻を入れたものは、ちょうどの時刻になる */
const isExact = (time: number): boolean => time % 3_600_000 !== 0 && time % 60_000 === 0

export function isSameIncident(a: ComparableAlert, b: ComparableAlert): boolean {
  if (clean(a.prefecture) !== clean(b.prefecture)) return false
  const [at, other] = [Date.parse(a.occurred_at), Date.parse(b.occurred_at)]
  const sameTime = at === other
  if (!(Math.abs(at - other) <= DUPLICATE_WINDOW_MS) || (!sameTime && isExact(at) && isExact(other))) return false
  const place = comparePlace(a, b)
  const [left, right] = [clean(a.description), clean(b.description)]
  const words = compareWords(left, right)
  if (place === 'different' || isDifferentVictim(left, right) || (words && words.likeness < DIFFERENT_WORDS)) return false

  const need = !sameTime || place === 'unknown' ? NEEDED.otherwise : isExact(at) ? NEEDED.sameMinute : NEEDED.sameHour
  if (words && words.likeness >= need.words && words.length >= need.length) return true
  const { pairs, likeness } = overlap(essence(a), essence(b))
  return likeness >= need.likeness && pairs >= need.pairs
}

// ---- 保存の計画 ----

/** 集めた事案と見比べる、保存済みの事案の範囲 */
export function comparisonRange(incoming: readonly ComparableAlert[]): { prefectures: string[]; from: string; to: string } {
  const times = incoming.map((alert) => Date.parse(alert.occurred_at))
  return {
    prefectures: [...new Set(incoming.map((alert) => alert.prefecture))],
    from: new Date(Math.min(...times) - DUPLICATE_WINDOW_MS).toISOString(),
    to: new Date(Math.max(...times) + DUPLICATE_WINDOW_MS).toISOString(),
  }
}

/** 場所と出典がくわしいものほど大きい。同じ事案が一度に届いたら、くわしい方を残す */
const detail = (alert: ComparableAlert): number => cityName(alert.city).length * 1000 + (alert.source_url ? 500 : 0) + Math.min(400, alert.description.length)
const byDetail = (a: ComparableAlert, b: ComparableAlert): number => detail(b) - detail(a)

/** 保存した文の中身をほぼ含んで、ずっと長いか。「男は60歳位、黒色野球帽」のような特徴が、あとから付いて届くことがある */
function isFuller(alert: ComparableAlert, stored: ComparableAlert): boolean {
  const [after, before] = [essence(alert), essence(stored)]
  return after.length >= before.length * 1.5 && overlap(after, before).likeness >= 0.7
}

/** 保存済みの事案に足りないものだけを書き足す。「名古屋市」で保存した事案の区が、あとから分かることが多い */
function complete(stored: StoredAlert, alert: ComparableAlert): StoredAlert {
  const [before, after] = [cityName(stored.city), cityName(alert.city)]
  const city = after && (!before || isWardOf(after, before)) ? alert.city : stored.city
  return isFuller(alert, stored)
    ? { ...stored, city, description: alert.description, source_url: alert.source_url ?? stored.source_url }
    : { ...stored, city, source_url: stored.source_url ?? alert.source_url }
}
const isCompleted = (before: StoredAlert, after: StoredAlert): boolean =>
  before.city !== after.city || before.source_url !== after.source_url || before.description !== after.description

/** 集めた事案を、新しいもの・保存済みに書き足すもの・重なりに分ける。notifies は、その種類の事案を通知するか */
export function planAlerts<T extends ComparableAlert>(incoming: readonly T[], stored: readonly StoredAlert[], notifies: (category: string) => boolean): AlertPlan<T> {
  // 通知しない種類(つきまといなど)で保存した事案が、通知する種類で届いたときは、通知が消えないようにまとめない
  const covers = (kept: ComparableAlert, alert: ComparableAlert) => isSameIncident(kept, alert) && (notifies(kept.category) || !notifies(alert.category))
  let known = [...stored].sort(byDetail)
  const fresh: T[] = []
  const duplicates: AlertPlan<T>['duplicates'] = []
  for (const alert of [...incoming].sort(byDetail)) {
    const kept = known.find((other) => covers(other, alert))
    if (kept) {
      duplicates.push({ of: kept.id, alert })
      // 書き足した内容で、次の事案と見比べる(「新潟市」の事案の区が分かったら、別の区の事案とはまとめない)
      known = known.map((other) => (other === kept ? complete(kept, alert) : other))
    } else if (fresh.some((other) => covers(other, alert))) duplicates.push({ of: 'new', alert })
    else fresh.push(alert)
  }
  const before = new Map(stored.map((alert) => [alert.id, alert]))
  return { fresh: incoming.filter((alert) => fresh.includes(alert)), completions: known.filter((alert) => isCompleted(before.get(alert.id)!, alert)), duplicates }
}
