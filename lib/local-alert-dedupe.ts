// AI が3時間ごとに集める声かけ・不審者の情報から、すでに保存した事案と同じものを見分ける。
//
// 過去24時間を集めるので、同じ事案が何度も届く。市の名前の細かさ(「名古屋市」と「名古屋市千種区」)・発生時刻・
// 文の書き方が毎回変わり、表の一意の条件(県・市・時刻)だけでは防げない。保存した行は、そのまま全員への通知になる。
//
// 守ること: 別の事案をまとめると、新しい事案が誰にも知らされない。それより二重に残るほうがよいので、
// 食い違いが1つでもあれば別の事案、手がかりが足りないときも別の事案とする。

export interface ComparableAlert {
  prefecture: string
  city: string | null
  category: string
  description: string
  source_url: string | null
  /** 発生時刻(ISO 8601)。分からない事案には、集めた時刻が入っている */
  occurred_at: string
  /** 集めて保存した時刻(ISO 8601) */
  created_at: string
}

export interface StoredAlert extends ComparableAlert { id: string }

export interface AlertPlan<T> {
  /** 新しい事案。保存して知らせる */
  fresh: T[]
  /** 保存済みの事案に、足りなかった区の名前・出典・くわしい説明を書き足すもの。知らせ直しはしない */
  completions: StoredAlert[]
  /** 同じ事案と判断して保存しないもの(alert)と、その相手(kept)。まちがいをあとから確かめられるように、記録に残す */
  duplicates: { kept: ComparableAlert; alert: T }[]
}

const clean = (text: string): string => text.normalize('NFKC').replace(/\s+/g, '')
const lettersOnly = (text: string): string => text.replace(/[^\p{L}\p{N}]/gu, '')
const pairsOf = (text: string): Set<string> => new Set(Array.from({ length: Math.max(0, text.length - 1) }, (_, index) => text.slice(index, index + 2)))

/** 短い方の文が、もう一方にどれだけ含まれるか。くわしい文と、短くまとめた文を比べるため */
function overlap(a: string, b: string): { pairs: number; likeness: number } {
  const [left, right] = [pairsOf(a), pairsOf(b)]
  const pairs = [...left].filter((pair) => right.has(pair)).length
  return { pairs, likeness: pairs / Math.max(1, Math.min(left.size, right.size)) }
}

// ---- 時刻 ----

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
/** 発生時刻が分からない事案の時刻は、保存の1〜2分前になる(本番の318件で、2〜60分前のものは0件) */
const UNKNOWN_TIME_MS = 10 * MINUTE_MS
/** 発生時刻が分からない事案を、どれだけ前の事案まで見比べるか */
const COMPARE_WINDOW_MS = 36 * HOUR_MS

/** minute=分まで分かる時刻で同じ / hour=「16時ごろ」どうしのように大まかな時刻で同じ / near=時刻は違うが、同じ事案かもしれない */
function compareTime(a: ComparableAlert, b: ComparableAlert): 'minute' | 'hour' | 'near' | 'different' {
  const [one, other] = [a, b].map((alert) => {
    const [at, saved] = [Date.parse(alert.occurred_at), Date.parse(alert.created_at)]
    // 毎時0分は「16時ごろ」、23:59:59 は「その日のいつか」の代わりに入っていることがある
    const exact = at % HOUR_MS !== 0 && at % MINUTE_MS === 0
    return { at, saved, exact, known: Math.abs(saved - at) > UNKNOWN_TIME_MS, day: Math.floor((at / HOUR_MS + 9) / 24) }
  })
  // 片方を保存したあとに起きているなら、同じ手口でも、また起きた新しい事案
  if ((one.known && one.at > other.saved) || (other.known && other.at > one.saved)) return 'different'
  if (!one.known || !other.known) return Math.abs(one.at - other.at) <= COMPARE_WINDOW_MS ? 'near' : 'different'
  if (one.at === other.at) return one.exact ? 'minute' : 'hour'
  return one.day !== other.day || (one.exact && other.exact) ? 'different' : 'near'
}

// ---- 場所 ----

/** 「勇払郡むかわ町」→「むかわ町」。郡山市・小郡市のような市の名前はそのまま */
const cityName = (city: string | null): string => clean(city ?? '').replace(/^.{1,5}郡(?=.+[町村]$)/, '')

/** 市と、その市の区か。「名古屋市」と「名古屋市千種区」 */
const isWardOf = (ward: string, city: string): boolean => city.endsWith('市') && ward.length > city.length && ward.startsWith(city)

/** 文の頭の日時。「12月21日(月)、午後4時頃、」 */
const WHEN = /^(?:(?:\d{4}年)?(?:\d{1,2}月)?\d{1,2}日(?:\([日月火水木金土]\))?、?)?(?:(?:午前|午後)?\d{1,2}時(?:\d{1,2}分)?(?:ごろ|ころ|頃)?に?、?)?/
/** 市区町村の名前のすぐあとの、町の名前 */
const TOWN = /^(?:大字|字)?(?![がをにでのはもとや内])([\p{L}ー]{1,10}?)(?:\d|丁目|地内|付近|周辺|[のでに])/u
/** 市区町村の名前がない文の、頭の町の名前。「大谷町の路上で」 */
const LEADING_TOWN = /^(?:大字|字)?([\p{L}ー]{1,10}?)(?:\d+丁目|\d+条|地内|付近|周辺|の(?:路上|道路|歩道|公園))/u

/** 市の名前の欄に区がなくても、文から区と町を読む。「横浜市」+「横浜市緑区中山6丁目の路上で」→ 横浜市緑区・中山 */
function placeOf({ city, description }: ComparableAlert): { city: string; town: string } {
  const name = cityName(city)
  const text = clean(description)
  const named = [name, name.match(/市(.+区)$/)?.[1] ?? ''].find((part) => part && text.includes(part))
  const rest = named ? text.slice(text.indexOf(named) + named.length) : text.replace(WHEN, '')
  const ward = name.endsWith('市') ? rest.match(/^[^、。市区]{1,4}区/)?.[0] ?? '' : ''
  return { city: name + ward, town: rest.slice(ward.length).match(named || ward ? TOWN : LEADING_TOWN)?.[1] ?? '' }
}

/** 同じ場所か。市が分からない事案は、同じとは言えない */
function isSamePlace(a: ComparableAlert, b: ComparableAlert): boolean {
  const [one, other] = [placeOf(a), placeOf(b)]
  const sameCity = one.city !== '' && (one.city === other.city || isWardOf(one.city, other.city) || isWardOf(other.city, one.city))
  return sameCity && (!one.town || !other.town || one.town === other.town)
}

// ---- 食い違い ----

/** 読み取れた内容が1つも重ならなければ、別の事案とみなす項目。片方に書かれていなければ、食い違いとはみなさない */
const FACETS: readonly (readonly RegExp[])[] = [
  // 被害にあった人(園児・小学生・中学生・高校生・大人)。「生徒」だけなら、中学生か高校生
  [/園児|幼児|未就学/, /小学|小中|児童|[男女]児/, /中学|^(?!.*高校).*生徒/, /高校|高生|^(?!.*中学).*生徒/, /(?:途中|通行中|歩いていた)の?(?:女性|男性)|(?<!見知らぬ|知らない|不審な)女性(?:が|に対|の身体)/],
  // 被害にあった子の性別
  [/女児|女子|女の子/, /男児|男子|男の子/],
  // 行き帰り
  [/登校|登下校|登園/, /下校|帰宅|下園/],
  // 相手の性別
  [/男(?!児|子|の子)/, /女(?!児|子|の子)/],
  // 乗り物と、車の種類
  [/自転車/, /(?<!自転|電|列|駐|停|乗|下)車|ワゴン|ワンボックス|ミニバン|トラック/, /バイク|スクーター|原付/],
  [/トラック/, /ワゴン|ワンボックス|ミニバン/, /乗用車|軽四|セダン/],
  // 車や服の色
  ['白', '黒', '赤', '青', '紺', '黄', '緑', '茶', '灰|グレー', '銀|シルバー'].map((color) => new RegExp(`(?:${color})(?:い|色|っぽ|系|髪)`)),
  // されたこと(声かけ・体に触る・見せる・つきまとう・撮る)
  [/声[をかが掛]|話し?[かが掛]け|語り|尋ね/, /触|つかま|掴|抱きつ|ぶつけ|押さ|蹴ら|殴|叩|たたか/, /下半身|露出|見せつけ/, /つきまと|後を.{0,4}つけ|あとを.{0,4}つけ|追いかけ/, /撮|スマートフォン|スマホ|カメラ/],
  // 場所の種類
  [/路上|道路|歩道/, /公園/, /駅|電車|バス/, /図書館|商業施設|店|スーパー|コンビニ/, /マンション|アパート|団地/],
]
/** 数が食い違えば、別の事案とみなす単位。「50〜60代」は 50 から 60 までの幅として、重なりを見る */
const UNITS = ['日', '時', '丁目', '条', '人', '歳?代', '歳(?!代)', '(?:cm|センチ)', '年生']

const facetsOf = (text: string, patterns: readonly RegExp[]): number[] => patterns.flatMap((pattern, index) => (pattern.test(text) ? [index] : []))
function rangeOf(text: string, unit: string): [number, number] | null {
  const values = [...text.matchAll(new RegExp(`(\\d+)(?:[~〜-](\\d+))?${unit}`, 'g'))].flatMap((match) => [match[1], match[2]].filter(Boolean).map(Number))
  return values.length > 0 ? [Math.min(...values), Math.max(...values)] : null
}

/** 相手の言葉(「何年生？」)と、場所としての学校(「小学校付近の路上で」)は、事案の中身ではないので除く */
const factsOf = ({ description }: ComparableAlert): string => clean(description).replace(/「[^」]*」/g, '').replace(/(?:小学校|中学校|高等学校|高校)(?!生)/g, '')

function contradicts(a: ComparableAlert, b: ComparableAlert): boolean {
  const [one, other] = [factsOf(a), factsOf(b)]
  return FACETS.some((patterns) => {
    const [left, right] = [facetsOf(one, patterns), facetsOf(other, patterns)]
    return left.length > 0 && right.length > 0 && !left.some((item) => right.includes(item))
  }) || UNITS.some((unit) => {
    const [left, right] = [rangeOf(one, unit), rangeOf(other, unit)]
    return left !== null && right !== null && (left[1] < right[0] || right[1] < left[0])
  })
}

// ---- かけられた言葉・文 ----

const quotes = (text: string): string[] => [...clean(text).matchAll(/「([^」]+)」/g)].map((match) => lettersOnly(match[1])).filter((words) => words.length >= 2)

/** 「」の中の、いちばん似ている言葉の組の、似ている割合と長さ。どちらかに言葉がなければ null */
function compareWords(a: ComparableAlert, b: ComparableAlert): { likeness: number; length: number } | null {
  const matches = quotes(a.description).flatMap((one) => quotes(b.description).map((other) => ({ likeness: one === other ? 1 : overlap(one, other).likeness, length: Math.min(one.length, other.length) })))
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

/** 時刻が同じとき、同じ事案と決めるのに要る、文の似ている割合と、重なる2文字の組の数 */
const SAME_TIME = { minute: { likeness: 0.55, pairs: 12 }, hour: { likeness: 0.75, pairs: 24 } } as const
/** かけられた言葉がこれより似ていなければ、別の事案 */
const DIFFERENT_WORDS = 0.6
/**
 * 時刻が違うとき。防犯情報は決まり文句が多く、別の事案でも文はよく似るので、文だけでは決めない。
 * めずらしい(長い)言葉をかけられていて、それがほぼ同じで、残りの文も似ているときだけ、同じ事案とみなす
 */
const RARE_WORDS = { likeness: 0.9, length: 8, text: 0.6 } as const

export function isSameIncident(a: ComparableAlert, b: ComparableAlert): boolean {
  const time = compareTime(a, b)
  if (time === 'different' || clean(a.prefecture) !== clean(b.prefecture) || !isSamePlace(a, b) || contradicts(a, b)) return false
  const words = compareWords(a, b)
  const { pairs, likeness } = overlap(essence(a), essence(b))
  if (time === 'near') return words !== null && words.likeness >= RARE_WORDS.likeness && words.length >= RARE_WORDS.length && likeness >= RARE_WORDS.text
  return (words === null || words.likeness >= DIFFERENT_WORDS) && likeness >= SAME_TIME[time].likeness && pairs >= SAME_TIME[time].pairs
}

// ---- 保存の計画 ----

/** 集めた事案と見比べる、保存済みの事案の範囲 */
export function comparisonRange(incoming: readonly ComparableAlert[]): { prefectures: string[]; from: string; to: string } {
  const times = incoming.map((alert) => Date.parse(alert.occurred_at))
  return {
    prefectures: [...new Set(incoming.map((alert) => alert.prefecture))],
    from: new Date(Math.min(...times) - COMPARE_WINDOW_MS).toISOString(),
    to: new Date(Math.max(...times) + COMPARE_WINDOW_MS).toISOString(),
  }
}

/** 場所と出典がくわしいものほど大きい */
const detail = (alert: ComparableAlert): number => cityName(alert.city).length * 1000 + (alert.source_url ? 500 : 0) + Math.min(400, alert.description.length)
const byDetail = (a: ComparableAlert, b: ComparableAlert): number => detail(b) - detail(a)

/** 残す文の中身をほぼ含んで、ずっと長いか。「男は60歳位、黒色野球帽」のような特徴が、あとから付いて届くことがある */
function isFuller(alert: ComparableAlert, kept: ComparableAlert): boolean {
  const [after, before] = [essence(alert), essence(kept)]
  return after.length >= before.length * 1.5 && overlap(after, before).likeness >= 0.7
}

/**
 * 残す方に足りないものだけを書き足す。「名古屋市」で保存した事案の区が、あとから分かることが多い。
 * 時刻が違う組には書き足さない(まとめたのがまちがいだったとき、元の正しい情報まで壊さないため)
 */
function complete<T extends ComparableAlert>(kept: T, alert: ComparableAlert): T {
  if (Date.parse(kept.occurred_at) !== Date.parse(alert.occurred_at)) return kept
  const fuller = isFuller(alert, kept)
  const city = isWardOf(cityName(alert.city), cityName(kept.city)) ? alert.city : kept.city
  const description = fuller ? alert.description : kept.description
  const source_url = (fuller ? alert.source_url : null) ?? kept.source_url ?? alert.source_url
  return city === kept.city && description === kept.description && source_url === kept.source_url ? kept : { ...kept, city, description, source_url }
}

/** 集めた事案を、新しいもの・保存済みに書き足すもの・重なりに分ける。notifies は、その種類の事案を通知するか */
export function planAlerts<T extends ComparableAlert>(incoming: readonly T[], stored: readonly StoredAlert[], notifies: (category: string) => boolean): AlertPlan<T> {
  // 通知しない種類(つきまといなど)で残した事案が、通知する種類で届いたときは、通知が消えないようにまとめない
  const covers = (kept: ComparableAlert, alert: ComparableAlert) => isSameIncident(kept, alert) && (notifies(kept.category) || !notifies(alert.category))
  const saved = [...stored].sort(byDetail).map((alert) => ({ before: alert, after: alert }))
  const fresh: { before: T; after: T }[] = []
  const duplicates: AlertPlan<T>['duplicates'] = []
  // くわしいものから見るので、同じ事案が一度に届いたら、くわしい方が残る
  for (const alert of [...incoming].sort(byDetail)) {
    const kept: { after: ComparableAlert } | undefined = saved.find(({ after }) => covers(after, alert)) ?? fresh.find(({ after }) => covers(after, alert))
    if (!kept) { fresh.push({ before: alert, after: alert }); continue }
    duplicates.push({ kept: kept.after, alert })
    // 書き足した内容で、次の事案と見比べる(「新潟市」の事案の区が分かったら、別の区の事案とはまとめない)
    kept.after = complete(kept.after, alert)
  }
  return {
    fresh: incoming.flatMap((alert) => fresh.filter(({ before }) => before === alert).map(({ after }) => after)),
    completions: saved.filter(({ before, after }) => before !== after).map(({ after }) => after),
    duplicates,
  }
}
