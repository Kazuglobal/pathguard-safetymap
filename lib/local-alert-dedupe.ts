// AI が3時間ごとに集める声かけ・不審者の情報から、すでに保存した事案と同じものを見分ける。
//
// 過去24時間を集めるので、同じ事案が何度も届く。市の名前の細かさ(「名古屋市」と「名古屋市千種区」)や文の書き方が
// 毎回変わり、表の一意の条件(県・市・時刻)だけでは防げない。保存した行は、そのまま全員への通知になる。
//
// 守ること: 別の事案をまとめると、新しい事案が誰にも知らされない。それより二重に残るほうがよいので、
// - 発生時刻が同じものだけをまとめる。時刻が違うもの・分からないものは、文がそっくりでもまとめない
//   (防犯情報は決まり文句が多く、同じ人が別の日や別の時刻に、また同じ言葉をかけることもある)
// - 場所・被害にあった人・相手・されたこと・かけられた言葉に、読み取れる食い違いがあれば、まとめない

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
/** 発生時刻が分からない事案の時刻は、保存の1〜2分前になる(本番の318件で、2〜60分前のものは0件) */
const UNKNOWN_TIME_MS = 10 * MINUTE_MS

/** 発生時刻。分からない事案は null */
function timeOf(alert: ComparableAlert): number | null {
  const at = Date.parse(alert.occurred_at)
  return Math.abs(Date.parse(alert.created_at) - at) > UNKNOWN_TIME_MS ? at : null
}

/** 分まで分かる時刻か。毎時0分は「16時ごろ」、23:59:59 は「その日のいつか」の代わりに入っていることがある */
const isExact = (at: number): boolean => at % (60 * MINUTE_MS) !== 0 && at % MINUTE_MS === 0

// ---- 場所 ----

/** 「勇払郡むかわ町」→「むかわ町」。郡山市・小郡市のような市の名前はそのまま */
const cityName = (city: string | null): string => clean(city ?? '').replace(/^.{1,5}郡(?=.+[町村]$)/, '')

/** 市と、その市の区か。「名古屋市」と「名古屋市千種区」 */
const isWardOf = (ward: string, city: string): boolean => city.endsWith('市') && ward.length > city.length && ward.startsWith(city)

/** 文や句の頭にある区の名前。「12月21日午後4時頃、西区の路上で」 */
const WARD = /(?:^|[、。])([^、。市区]{1,4}区)/
/** 市区の名前のすぐあとの、町の名前 */
const TOWN = /^(?:大字|字)?(?![がをにでのはもとや内])([\p{L}ー]{1,10}?)(?:\d|丁目|地内|付近|周辺|[のでに])/u
/** 文や句の頭にある、町や駅・公園の名前。「大谷町の路上で」「下校中の児童が、今池1丁目の路上で」 */
const CLAUSE_TOWN = /(?:^|[、。])(?:大字|字)?([\p{L}ー]{1,10}?)(?:\d+丁目|\d+条|地内|付近|周辺|の(?:路上|道路|歩道)|の?公園|駅)/u

/** 市の名前の欄に区がなくても、文から区と町を読む。「横浜市」+「横浜市緑区中山6丁目の路上で」→ 横浜市緑区・中山 */
function placeOf({ city, description }: ComparableAlert): { city: string; town: string } {
  const name = cityName(city)
  const text = clean(description)
  const named = [name, name.match(/市(.+区)$/)?.[1] ?? ''].find((part) => part && text.includes(part))
  const rest = named ? text.slice(text.indexOf(named) + named.length) : text
  const ward = name.endsWith('市') ? rest.match(WARD)?.[1] ?? '' : ''
  const tail = ward ? rest.slice(rest.indexOf(ward) + ward.length) : rest
  const town = (named || ward ? tail.match(TOWN) : null) ?? tail.match(CLAUSE_TOWN)
  return { city: name + ward, town: town?.[1] ?? '' }
}

/** 同じ場所か。市が分からない事案は、同じとは言えない */
function isSamePlace(a: ComparableAlert, b: ComparableAlert): boolean {
  const [one, other] = [placeOf(a), placeOf(b)]
  const sameCity = one.city !== '' && (one.city === other.city || isWardOf(one.city, other.city) || isWardOf(other.city, one.city))
  return sameCity && (!one.town || !other.town || one.town === other.town)
}

// ---- 食い違い ----

/** 年代の分け方(10〜20代・30〜40代・50〜60代・70代から)。「若い」「高齢」は幅が広いので、2つの年代にまたがらせる */
const AGE_BANDS = [
  { decade: '[12]0', age: '1[89]|2\\d', word: '若い' },
  { decade: '[34]0', age: '[34]\\d', word: '若い' },
  { decade: '[56]0', age: '[56]\\d', word: '高齢|年配' },
  { decade: '[789]0', age: '[789]\\d', word: '高齢|年配' },
] as const
/** 子の年齢(17歳まで) */
const CHILD_AGE = '(?<!\\d)(?:\\d|1[0-7])'
/** 「20〜30代」「5、6歳」「20歳から30歳」のように幅のある書き方では、前の数も読む */
const RANGE = '(?:(?:[・、]|[歳才]?(?:[〜~]|から))\\d+)?'
/** 相手の年齢の書き方(「65歳くらい」「65歳の男」)。被害にあった人は「25歳の女性」「8歳の女児」のように書かれる */
const OF_SUSPECT = '(?:位|くらい|ぐらい|前後|ほど|の(?:見知らぬ|不審な)?[男女](?![性児子]|の子))'

/** どちらにも相手にない内容があれば、別の事案とみなす項目。片方にだけ書かれていることは、食い違いとはみなさない */
const FACETS: readonly (readonly RegExp[])[] = [
  // 被害にあった人(園児・小学生・中学生・高校生)。「生徒」だけなら、中学生か高校生
  [/園児|幼児|未就学/, /小学|小中|児童|[男女]児/, /中学|^(?!.*高校).*生徒/, /高校|高生|^(?!.*中学).*生徒/],
  // 被害にあった子の性別
  [/女児|女子|女の子/, /男児|男子|男の子/],
  // 行き帰り
  [/登校|登下校|登園/, /下校|帰宅|下園/],
  // 相手の性別
  [/男(?!児|子|の子)/, /女(?!児|子|の子)/],
  // 相手の年代
  [/[12]0(?:歳?代|歳)|若い/, /[34]0(?:歳?代|歳)/, /[56]0(?:歳?代|歳)/, /[789]0(?:歳?代|歳)|高齢|年配/],
  // 相手の年代。「25歳くらい」のように年齢で書かれたものも読む。上の行には足さず、別の行にする
  // (足すと、どちらの文にも「25歳の女性」とあるだけで、相手が20代と60代の違いが隠れ、別の事案をまとめてしまう)
  AGE_BANDS.map(({ decade, age, word }) => new RegExp(`${decade}${RANGE}[歳才]?代|(?:${age})${RANGE}[歳才]${OF_SUSPECT}|${word}`)),
  // 年齢。だれの年齢でも、子どもと、大人の年代に分けて見る(片方に子の年齢だけ、もう片方に相手の年齢だけがあるときも分ける。二重に残る側に倒す)
  [CHILD_AGE, ...AGE_BANDS.map(({ age }) => `(?:${age})`)].map((age) => new RegExp(`${age}${RANGE}[歳才](?!代)`)),
  // 乗り物
  [/自転車/, /(?<!自転|電|列|駐|停|乗|下)車|ワゴン|ワンボックス|ミニバン|トラック/, /バイク|スクーター|原付/],
  // 車や服の色
  ['白', '黒', '赤', '青', '紺', '水', '黄', '緑', '茶', '灰|グレー', '銀|シルバー'].map((color) => new RegExp(`(?:${color})(?:い|色|っぽ|系|髪|の[^。、]{0,6}(?:車|服|上着|帽|ジャンパー))`)),
  // 持ち物
  [/刃物|ナイフ|包丁|のこぎり/, /棒|木刀|鉄パイプ/, /傘/],
  // されたこと(声かけ・体に触る・見せる・つきまとう・撮る)
  [/声[をかが掛]|話し?[かが掛]け|語り|尋ね/, /触|つか[まみむん]|掴|抱きつ|ぶつけ|押さ|蹴ら|殴|叩|たた[かくい]/, /下半身|露出|見せつけ/, /つきまと|後を.{0,4}つけ|あとを.{0,4}つけ|追いかけ/, /撮|スマートフォン|スマホ|カメラ/],
]
/** 同じように見る、数そのもの。人数・丁目・子の年齢・子の学年 */
const COUNTS = ['\\d+(?=人)', '\\d+(?=丁目)', `${CHILD_AGE}(?=${RANGE}[歳才](?!代))`, `\\d+(?=${RANGE}年生)`].map((pattern) => new RegExp(pattern, 'g'))

/** 項目ごとに、文から読み取れた内容。相手の言葉(「何年生？」)と、場所としての学校(「小学校付近の路上で」)は、事案の中身ではないので除く */
function readingsOf({ description }: ComparableAlert): string[][] {
  const text = clean(description).replace(/「[^」]*」/g, '').replace(/(?:小学校|中学校|高等学校|高校)(?!生)/g, '')
  return [
    ...FACETS.map((patterns) => patterns.flatMap((pattern, index) => (pattern.test(text) ? [String(index)] : []))),
    ...COUNTS.map((pattern): string[] => text.match(pattern) ?? []),
  ]
}

const hasOwn = (mine: readonly string[], others: readonly string[]): boolean => mine.some((item) => !others.includes(item))
function contradicts(a: ComparableAlert, b: ComparableAlert): boolean {
  const others = readingsOf(b)
  return readingsOf(a).some((mine, index) => hasOwn(mine, others[index]) && hasOwn(others[index], mine))
}

// ---- かけられた言葉・文 ----

const quotes = (text: string): string[] => [...clean(text).matchAll(/「([^」]+)」/g)].map((match) => lettersOnly(match[1])).filter((words) => words.length >= 2)

/** 「」の中の、いちばん似ている言葉の組の、似ている割合。どちらかに言葉がなければ null */
function likenessOfWords(a: ComparableAlert, b: ComparableAlert): number | null {
  const found = quotes(a.description).flatMap((one) => quotes(b.description).map((other) => (one === other ? 1 : overlap(one, other).likeness)))
  return found.length > 0 ? Math.max(...found) : null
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

/** 同じ事案と決めるのに要る、文の似ている割合と、重なる2文字の組の数。時刻が大まかなときは、高くする */
const NEEDED = { exact: { likeness: 0.55, pairs: 12 }, rough: { likeness: 0.75, pairs: 24 } } as const
/** かけられた言葉がこれより似ていなければ、別の事案 */
const DIFFERENT_WORDS = 0.6

export function isSameIncident(a: ComparableAlert, b: ComparableAlert): boolean {
  const at = timeOf(a)
  if (at === null || at !== timeOf(b)) return false
  if (clean(a.prefecture) !== clean(b.prefecture) || !isSamePlace(a, b) || contradicts(a, b)) return false
  const words = likenessOfWords(a, b)
  if (words !== null && words < DIFFERENT_WORDS) return false
  const { pairs, likeness } = overlap(essence(a), essence(b))
  const need = isExact(at) ? NEEDED.exact : NEEDED.rough
  return likeness >= need.likeness && pairs >= need.pairs
}

// ---- 保存の計画 ----

/** 集めた事案と見比べる、保存済みの事案の範囲。発生時刻が同じものだけをまとめるので、前後の幅は要らない */
export function comparisonRange(incoming: readonly ComparableAlert[]): { prefectures: string[]; from: string; to: string } {
  const times = incoming.map((alert) => Date.parse(alert.occurred_at))
  return {
    prefectures: [...new Set(incoming.map((alert) => alert.prefecture))],
    from: new Date(Math.min(...times)).toISOString(),
    to: new Date(Math.max(...times)).toISOString(),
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

/** 残す方に足りないものだけを書き足す。「名古屋市」で保存した事案の区が、あとから分かることが多い */
function complete<T extends ComparableAlert>(kept: T, alert: ComparableAlert): T {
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
