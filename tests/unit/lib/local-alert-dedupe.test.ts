// @vitest-environment node
// 「同じ事案」の例は、2026年11〜12月に本番で実際に二重に保存され、2回通知されていたもの(公開された防犯情報)
import { describe, expect, it } from 'vitest'

import { comparisonRange, isSameIncident, planAlerts as plan, type ComparableAlert, type StoredAlert } from '@/lib/local-alert-dedupe'
import { shouldNotifyAlert } from '@/lib/push-notifications/notify-local-alert'

/** 保存の時刻は、省くと月末(どの事案も、起きた時刻が分かっていることになる) */
const alert = (city: string | null, occurred_at: string, description: string, rest: Partial<ComparableAlert> = {}): ComparableAlert => ({
  prefecture: '愛知県', city, category: 'voice_call', description, source_url: null, occurred_at: `2026-${occurred_at}:00.000Z`, created_at: '2026-12-31T00:00:00.000Z', ...rest,
})
/** 発生時刻が分からず、集めた時刻(保存の1分前)が入った事案 */
const unknownTime = (base: ComparableAlert): ComparableAlert => ({ ...base, created_at: base.occurred_at.replace(':00.000Z', ':58.000Z') })
const stored = (id: string, base: ComparableAlert): StoredAlert => ({ id, ...base })
const planAlerts = (incoming: ComparableAlert[], saved: StoredAlert[]) => plan(incoming, saved, shouldNotifyAlert)

const TOUCHED = '下校中の女子中学生が、自転車に乗った20代くらいの見知らぬ男に体を触られる事案が発生した。'
const HIGHWAY = '下校中の女子生徒が、白い車を運転する男から「高速道路どこにある。お菓子あげるから教えて」と声をかけられました。'
const SHOULDER = {
  city: alert('名古屋市', '12-21T03:15', '集団下校中の小学生に、見知らぬ男が連続で肩をぶつける事案が発生した。', { category: 'suspicious' }),
  ward: alert('名古屋市千種区', '12-21T03:15', '集団下校中の小学生に対し、男が連続で肩をぶつける事案が発生した。', { category: 'suspicious' }),
}

describe('isSameIncident: 同じ事案', () => {
  it.each<[string, ComparableAlert, ComparableAlert]>([
    ['市と、その市の区', SHOULDER.city, SHOULDER.ward],
    [
      '郡の名前の有無と、書き方の違い',
      alert('むかわ町', '12-01T23:25', '通学中の女子生徒が不審な男から「この前助けてくれてありがとう」と声をかけられ、菓子を渡されそうになりました。'),
      alert('勇払郡むかわ町', '12-01T23:25', '通学中の女子生徒が身に覚えのない話を語り掛けられ、菓子を渡されそうになる事案が発生した。'),
    ],
    [
      '毎時0分どうし。区の名前が、片方は文の中にだけある',
      alert('新潟市', '12-10T06:00', '新潟市南区月潟の図書館で、女子中学生が見知らぬ男につきまとわれ、学年や生年月日、担任の名前をしつこく尋ねられた。'),
      alert('新潟市南区', '12-10T06:00', '図書館で女子中学生が見知らぬ男につきまとわれ、学年や生年月日、担任の先生の名前などをしつこく尋ねられました。'),
    ],
    [
      'かけられた言葉が、片方にだけ書かれている',
      alert('新潟市', '11-30T08:30', '新潟市南区西萱場地内の道路上で、下校中の女子中学生が男から声をかけられる事案が発生した。'),
      alert('新潟市南区', '11-30T08:30', '下校中の女子中学生が男から「どこの中学校なの。かわいいね」と声をかけられる事案が発生した。'),
    ],
  ])('%s', (_name, a, b) => {
    expect(isSameIncident(a, b)).toBe(true)
    expect(isSameIncident(b, a)).toBe(true)
  })
})

describe('isSameIncident: 別の事案(まとめると、新しい事案が誰にも知らされない)', () => {
  const at = (time: string) => alert('東根市', time, HIGHWAY)
  it.each<[string, ComparableAlert, ComparableAlert]>([
    ['文も言葉もまったく同じでも、同じ日の違う時刻(同じ人が、また声をかけている)', at('12-15T07:05'), at('12-15T07:50')],
    ['文も言葉もまったく同じでも、片方の時刻が大まか', at('12-15T07:00'), at('12-15T07:40')],
    ['文も言葉もまったく同じでも、翌日の同じ時刻', at('12-15T07:00'), at('12-16T07:00')],
    ['どちらも時刻が分からず、同じ「集めた時刻」が入っている', unknownTime(SHOULDER.city), unknownTime(SHOULDER.ward)],
    ['片方の時刻が分からず、「集めた時刻」がたまたま同じ', SHOULDER.city, unknownTime(SHOULDER.ward)],
    ['県が違う', SHOULDER.city, { ...SHOULDER.ward, prefecture: '岐阜県' }],
    ['市が違う(実際にあった、となりの市どうし)', alert('上越市', '11-30T06:30', TOUCHED), alert('妙高市', '11-30T06:30', TOUCHED)],
    ['片方の市が分からない', { ...SHOULDER.city, city: null }, SHOULDER.ward],
    ['どちらも市が分からない', { ...SHOULDER.city, city: null }, { ...SHOULDER.ward, city: '' }],
    ['区が違う', { ...SHOULDER.ward, city: '名古屋市西区' }, SHOULDER.ward],
    ['市の名前のあとの区が違う', alert('名古屋市', '12-21T03:15', `名古屋市西区の路上で、${SHOULDER.city.description}`), SHOULDER.ward],
    ['日時のあとの区が違う', alert('名古屋市', '12-21T03:15', `12月21日午後0時15分頃、西区栄生町の路上で、${SHOULDER.city.description}`), SHOULDER.ward],
    ['文の途中の区が違う', alert('名古屋市', '12-21T03:15', '集団下校中の小学生に、西区内の路上で、見知らぬ男が連続で肩をぶつける事案が発生した。'), SHOULDER.ward],
    ['区の名前のすぐあとの町が違う', alert('名古屋市', '12-21T03:15', `名古屋市千種区今池で、${SHOULDER.city.description}`), alert('名古屋市千種区', '12-21T03:15', `名古屋市千種区本山町で、${SHOULDER.ward.description}`)],
    ['市の名前を書かず、町の名前から始まる文で、町が違う', alert('名古屋市', '12-21T03:15', `今池の路上で、${SHOULDER.city.description}`), alert('名古屋市千種区', '12-21T03:15', `東今池の路上で、${SHOULDER.ward.description}`)],
    ['文の途中の町が違う', alert('名古屋市', '12-21T03:15', '集団下校中の小学生に、今池1丁目の路上で、見知らぬ男が連続で肩をぶつける事案が発生した。'), alert('名古屋市千種区', '12-21T03:15', '集団下校中の小学生に、本山町の路上で、見知らぬ男が連続で肩をぶつける事案が発生した。')],
    ['公園の名前が違う', alert('名古屋市', '12-21T03:15', `白川公園で、${SHOULDER.city.description}`), alert('名古屋市千種区', '12-21T03:15', `鶴舞公園で、${SHOULDER.ward.description}`)],
    [
      '出だしが同じでも、残りの文が違う',
      alert('横浜市', '12-21T07:20', '帰宅途中の女子高校生が、外国人風の男に道を尋ねられ、地図を見せたところ、腕をつかまれて連れて行かれそうになる事案が発生した。'),
      alert('横浜市港北区', '12-21T07:20', '帰宅途中の女子高校生が、外国人風の男に腕をつかまれ、財布を出すように言われたため、大声を出して逃げ、近所の人に助けを求めた。'),
    ],
    [
      'かけられた言葉だけが違う',
      alert('名古屋市', '12-21T08:40', '帰宅途中の女子生徒らに、見知らぬ男が「ちょっとお姉さん」などと声をかける事案が発生しました。'),
      alert('名古屋市南区', '12-21T08:40', '帰宅途中の女子生徒らに、見知らぬ男が「2人？」などと声をかける事案が発生しました。'),
    ],
    [
      '毎時0分どうしは、短い言葉が同じでも、残りの文がもっと似ていなければまとめない',
      alert('横浜市', '12-21T07:00', '駅のホームで女子高校生が、スーツ姿の男に「かわいいね」と声をかけられ、体を触られた。'),
      alert('横浜市港北区', '12-21T07:00', '帰宅途中の女子高校生が、外国人風の男に「かわいいね」と声をかけられ、つきまとわれた。'),
    ],
    ['中身がほとんどなく、同じとも違うとも言えない', alert('横浜市', '12-21T07:20', 'つきまとい事案が発生しました。'), alert('横浜市緑区', '12-21T07:20', 'つきまとい事案が発生しました。')],
    ['時刻の代わりに、その日の終わり(23:59:59)が入ったものは、大まかな時刻とみなす', { ...SHOULDER.city, occurred_at: '2026-12-20T14:59:59.000Z' }, { ...SHOULDER.ward, occurred_at: '2026-12-20T14:59:59.000Z' }],
  ])('%s', (_name, a, b) => {
    expect(isSameIncident(a, b)).toBe(false)
    expect(isSameIncident(b, a)).toBe(false)
  })

  it.each<[string, string, string, string?]>([
    ['学校の段階', '女子中学生', '女子高校生'],
    ['子の性別', '女子中学生', '男子中学生'],
    ['相手の性別', '見知らぬ男', '高齢の女性'],
    ['登校と下校', '下校中', '登校中'],
    ['相手の年代', '20代', '60代'],
    ['相手の年代(数字と言葉)', '20代くらいの', '高齢の'],
    ['相手の年代(前から分けていたものは、年齢を読むようにしても分けたまま)', '30代くらいの', '若い', TOUCHED.replace('20代', '30代')],
    ['相手の年齢(10の倍数でない数)', '25歳', '65歳', TOUCHED.replace('20代', '25歳')],
    ['相手の年齢(55歳と85歳)', '55歳', '85歳', TOUCHED.replace('20代', '55歳')],
    ['相手の年齢(18歳と45歳)', '18歳', '45歳', TOUCHED.replace('20代', '18歳')],
    ['相手の年齢(「才」という書き方)', '25才', '65才', TOUCHED.replace('20代', '25才')],
    ['相手の年代と年齢', '20代', '65歳'],
    ['相手の年齢(片方が17歳まで)', '15歳', '65歳', TOUCHED.replace('20代', '15歳')],
    ['相手の年齢と、年配という言葉', '25歳くらいの', '年配の', TOUCHED.replace('20代', '25歳')],
    ['相手の年齢(「くらい」が付かない書き方)', '25歳', '60代', TOUCHED.replace('20代くらいの見知らぬ', '25歳の')],
    ['相手の年代(どちらの文にも、被害にあった大人の年齢があるとき)', '20代', '60代', TOUCHED.replace('女子中学生', '25歳の女性')],
    ['相手の年齢(どちらの文にも、被害にあった大人の年齢があるとき)', '25歳', '65歳', TOUCHED.replace('20代', '25歳').replace('女子中学生', '28歳の女性')],
    ['相手の年齢(どちらの文にも、被害にあった大人の年齢があるとき。「位」という書き方)', '25歳', '65歳', TOUCHED.replace('20代くらい', '25歳位').replace('女子中学生', '28歳の女性')],
    ['相手の年齢(どちらの文にも、被害にあった子の年齢があるとき)', '25歳', '65歳', TOUCHED.replace('20代', '25歳').replace('女子中学生', '13歳の女子中学生')],
    ['被害にあった大人の年齢', '35歳', '75歳', TOUCHED.replace('女子中学生', '35歳の女性')],
    ['子の年齢', '13歳', '15歳', TOUCHED.replace('女子中学生', '13歳の女子中学生')],
    ['子の年齢(1けた)', '8歳', '9歳', TOUCHED.replace('女子中学生', '8歳の女児')],
    ['子の学年', '1年生', '3年生', TOUCHED.replace('女子中学生', '中学1年生の女子生徒')],
    ['乗り物', '自転車', '白い乗用車'],
    ['乗り物(「駐車場」「乗車」は車と読まない)', 'バイク', '軽トラック', TOUCHED.replace('自転車に乗った', '駐車場でバイクに乗車した')],
    ['車の色', '白い', '黒い', TOUCHED.replace('自転車', '白い車')],
    ['車の色(「白の」という書き方と、水色)', '白の', '水色の', TOUCHED.replace('自転車', '白の軽自動車')],
    ['相手の持ち物', '刃物', '傘', TOUCHED.replace('見知らぬ', '刃物を持った')],
    ['人数', '2人', '5人', TOUCHED.replace('中学生', '中学生2人')],
    ['丁目', '1丁目', '5丁目', `今池1丁目の路上で、${TOUCHED}`],
    ['されたこと', '体を触られる', '写真を撮られる'],
    ['されたこと(どちらにもある「声かけ」のほか)', '体を触られる', '写真を撮られる', TOUCHED.replace('に体を', 'に声をかけられ、体を')],
  ])('場所も時刻も文もほぼ同じでも、中身が1つ食い違う: %s', (_name, word, other, text = TOUCHED) => {
    const [city, ward] = [alert('名古屋市', '12-10T07:20', text), alert('名古屋市西区', '12-10T07:20', text)]
    expect(text).toContain(word)
    expect(isSameIncident(city, ward)).toBe(true)
    expect(isSameIncident(city, { ...ward, description: text.replace(word, other) })).toBe(false)
  })

  it('片方にだけ書かれていることは、食い違いとはみなさない', () => {
    const [city, ward] = [alert('名古屋市', '12-10T07:20', TOUCHED), alert('名古屋市西区', '12-10T07:20', TOUCHED)]
    expect(isSameIncident(city, { ...ward, description: TOUCHED.replace('20代くらいの', '').replace('自転車に乗った', '') })).toBe(true)
    expect(isSameIncident(city, { ...ward, description: TOUCHED.replace('女子中学生', '女子生徒') })).toBe(true)
  })

  it.each<[string, string, string]>([
    ['年代と年齢', '20代くらいの', '25歳くらいの'],
    ['同じ年代の、違う年齢', '25歳くらいの', '28歳くらいの'],
    ['年代と、幅のある年齢', '60代くらいの', '60〜65歳位の'],
    ['幅のある年代と、年齢', '20〜30代の', '25歳くらいの'],
    ['幅のある年齢と、年代', '45〜55歳位の', '40代後半くらいの'],
    ['「から」でつないだ年齢と、年代', '20歳から30歳くらいの', '20代くらいの'],
    ['「歳」が2つある幅と、年齢', '20歳〜30歳位の', '25歳くらいの'],
    ['年齢と、高齢という言葉', '65歳くらいの', '高齢の'],
    ['年齢と、若いという言葉', '35歳くらいの', '若い'],
  ])('同じ人の年ごろの、書き方の違いは、食い違いとはみなさない: %s', (_name, one, other) => {
    const [city, ward] = [one, other].map((age) => TOUCHED.replace('20代くらいの', age))
    expect(isSameIncident(alert('名古屋市', '12-10T07:20', city), alert('名古屋市西区', '12-10T07:20', ward))).toBe(true)
  })

  it.each<[string, string, string]>([
    ['子の年齢', '13歳の女子中学生', '女子中学生'],
    ['大人の年齢', '25歳の女性', '女性'],
    ['子の年齢の幅', '5〜6歳の女児', '5歳くらいの女児'],
    ['子の学年の幅', '小学3・4年生の女児', '小学3年生の女児'],
  ])('片方の文にだけ被害にあった人の年齢があり、もう片方にだけ相手の年代があっても、食い違いとはみなさない: %s', (_name, one, other) => {
    const [city, ward] = [TOUCHED.replace('女子中学生', one).replace('20代くらいの', ''), TOUCHED.replace('女子中学生', other).replace('20代', '60代')]
    expect(isSameIncident(alert('名古屋市', '12-10T07:20', city), alert('名古屋市西区', '12-10T07:20', ward))).toBe(true)
  })

  it('被害にあった子を、場所としての学校の名前や、相手の言葉から読まない', () => {
    const near = (who: string, words: string) => `小学校付近の路上で、下校中の${who}が、見知らぬ男に「${words}」と声をかけられ、後をつけられる事案が発生した。`
    const [city, ward] = [alert('名古屋市', '12-10T07:20', near('女子中学生', '何年生')), alert('名古屋市西区', '12-10T07:20', near('女子児童', '何年生'))]
    expect(isSameIncident(city, ward)).toBe(false)
    expect(isSameIncident({ ...city, description: near('女子中学生', '小学生なの') }, { ...ward, description: near('女子児童', '小学生なの') })).toBe(false)
    expect(isSameIncident({ ...city, description: near('女子中学生', '小学生なの') }, { ...ward, description: near('女子生徒', '小学生なの') })).toBe(true)
  })
})

describe('planAlerts', () => {
  const other = alert('半田市', '12-21T05:10', '公園で遊んでいた男児が、男に腕をつかまれる事案が発生した。')

  it('保存済みの事案は保存せず、新しい事案だけを、届いた順のまま残す', () => {
    const last = alert('岡崎市', '12-21T06:10', '路上で、女子高校生が自転車の男に後ろから体を触られた。')
    const result = planAlerts([other, SHOULDER.ward, last], [stored('a1', SHOULDER.ward)])
    expect(result).toEqual({ fresh: [other, last], completions: [], duplicates: [{ kept: stored('a1', SHOULDER.ward), alert: SHOULDER.ward }] })
  })

  it('「名古屋市」で保存した事案の区と出典があとから分かったら書き足し、書き足す前の内容を記録に残す', () => {
    const before = stored('a1', SHOULDER.city)
    const later = { ...SHOULDER.ward, source_url: 'https://example.com/later' }
    const result = planAlerts([later], [before])
    expect(result.fresh).toEqual([])
    expect(result.completions).toEqual([{ ...before, city: '名古屋市千種区', source_url: 'https://example.com/later' }])
    expect(result.duplicates).toEqual([{ kept: before, alert: later }])
  })

  it('保存済みの方がくわしければ、何も変えない', () => {
    const before = stored('a1', { ...SHOULDER.ward, source_url: 'https://example.com/first' })
    expect(planAlerts([{ ...SHOULDER.city, source_url: 'https://example.com/later' }], [before])).toMatchObject({ fresh: [], completions: [] })
  })

  it('相手の特徴が付いたくわしい文が届いたら、説明と出典をそちらに替える', () => {
    const before = stored('a1', alert('名古屋市', '12-18T23:25', '12月19日午前8時25分頃、名古屋市名東区藤が丘地内の路上で、男が女子生徒等に対して声を掛ける事案が発生。', { source_url: 'https://example.com/first' }))
    const fuller = alert('名古屋市名東区', '12-18T23:25', '名東区藤が丘の路上で、男が女子生徒等に声を掛ける事案が発生。男は60歳位、黒色上衣と黒色野球帽を着用していた。', { source_url: 'https://example.com/later' })
    expect(planAlerts([fuller], [before]).completions).toEqual([{ ...before, ...fuller }])
    expect(planAlerts([{ ...fuller, source_url: null }], [before]).completions).toEqual([{ ...before, ...fuller, source_url: 'https://example.com/first' }])
  })

  it('区が分かった事案に、別の区の事案をまとめない', () => {
    const text = '下校中の女子中学生が男から声をかけられる事案が発生した。'
    const [south, east] = [alert('新潟市南区', '11-30T08:30', text), alert('新潟市東区', '11-30T08:30', text)]
    const result = planAlerts([south, east], [stored('a1', alert('新潟市', '11-30T08:30', text))])
    expect(result.completions).toHaveLength(1)
    expect([result.completions[0].city, result.fresh[0].city].sort()).toEqual(['新潟市南区', '新潟市東区'].sort())
  })

  it('一度に届いた中の重なりは、場所のくわしい方を残し、出典がなければもう一方から補う', () => {
    const city = { ...SHOULDER.city, source_url: 'https://example.com/city' }
    const result = planAlerts([city, other, SHOULDER.ward], [])
    expect(result.fresh).toEqual([other, { ...SHOULDER.ward, source_url: 'https://example.com/city' }])
    expect(result.duplicates).toEqual([{ kept: SHOULDER.ward, alert: city }])
  })

  it('通知しない種類で保存した事案が、通知する種類で届いたら、まとめない(通知が消えないように)', () => {
    const quiet = { ...SHOULDER.city, category: 'following' }
    expect(planAlerts([SHOULDER.ward], [stored('a1', quiet)]).fresh).toEqual([SHOULDER.ward])
    expect(planAlerts([{ ...SHOULDER.ward, category: 'following' }], [stored('a1', SHOULDER.city)]).fresh).toEqual([])
  })
})

describe('comparisonRange', () => {
  it('集めた事案の都道府県と、いちばん古い・新しい発生時刻を返す', () => {
    expect(comparisonRange([SHOULDER.city, SHOULDER.ward, { ...SHOULDER.city, prefecture: '東京都', occurred_at: '2026-12-22T03:15:00.000Z' }])).toEqual({
      prefectures: ['愛知県', '東京都'], from: '2026-12-21T03:15:00.000Z', to: '2026-12-22T03:15:00.000Z',
    })
  })
})
