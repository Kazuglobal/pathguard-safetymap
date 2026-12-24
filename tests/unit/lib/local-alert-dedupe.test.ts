// @vitest-environment node
// 「同じ事案」の例は、2026年11〜12月に本番で実際に二重に保存され、2回通知されていたもの(公開された防犯情報)
import { describe, expect, it } from 'vitest'

import { comparisonRange, isSameIncident, planAlerts as plan, type ComparableAlert, type StoredAlert } from '@/lib/local-alert-dedupe'
import { shouldNotifyAlert } from '@/lib/push-notifications/notify-local-alert'

const alert = (city: string | null, occurred_at: string, description: string, rest: Partial<ComparableAlert> = {}): ComparableAlert => ({
  prefecture: '愛知県', city, category: 'voice_call', description, source_url: null, occurred_at: `${occurred_at}:00.000Z`, ...rest,
})
const stored = (id: string, base: ComparableAlert): StoredAlert => ({ id, ...base })
const planAlerts = (incoming: ComparableAlert[], saved: StoredAlert[]) => plan(incoming, saved, shouldNotifyAlert)

const SHOULDER = {
  city: alert('名古屋市', '2026-12-21T03:15', '集団下校中の小学生に、見知らぬ男が連続で肩をぶつける事案が発生した。', { category: 'suspicious' }),
  ward: alert('名古屋市千種区', '2026-12-21T03:15', '集団下校中の小学生に対し、男が連続で肩をぶつける事案が発生した。', { category: 'suspicious' }),
}

describe('isSameIncident: 同じ事案', () => {
  it.each<[string, ComparableAlert, ComparableAlert]>([
    ['市と、その市の区', SHOULDER.city, SHOULDER.ward],
    [
      '郡の名前の有無と、書き方の違い',
      alert('むかわ町', '2026-12-01T23:25', '通学中の女子生徒が不審な男から「この前助けてくれてありがとう」と声をかけられ、菓子を渡されそうになりました。'),
      alert('勇払郡むかわ町', '2026-12-01T23:25', '通学中の女子生徒が身に覚えのない話を語り掛けられ、菓子を渡されそうになる事案が発生した。'),
    ],
    [
      '区の名前が、片方は文の中にだけある',
      alert('新潟市', '2026-12-10T06:00', '新潟市南区月潟の図書館で、女子中学生が見知らぬ男につきまとわれ、学年や生年月日、担任の名前をしつこく尋ねられた。'),
      alert('新潟市南区', '2026-12-10T06:00', '図書館で女子中学生が見知らぬ男につきまとわれ、学年や生年月日、担任の先生の名前などをしつこく尋ねられました。'),
    ],
    [
      '時刻は違うが、かけられた言葉が同じ',
      alert('東根市', '2026-12-15T07:05', '徒歩で下校中の女子生徒が、白色の車を運転する男から「高速道路どこにある。お菓子あげるから教えて」などと声を掛けられました。'),
      alert('東根市', '2026-12-15T03:00', '下校中の女子生徒が、白い車を運転する男から「高速道路どこにある。お菓子あげるから教えて」と声をかけられました。'),
    ],
    [
      '時刻は違うが、めずらしい中身が長く重なる',
      alert('須坂市', '2026-12-08T23:00', '下校中の小学生3人が刃物のようなものを持った不審な男にしつこくあとをつけられる事案が発生した。'),
      alert('須坂市', '2026-12-08T07:00', '下校中の小学生3人が、刃物のようなものを持った不審な男にあいさつを交わされた後、後をつけられる事案が発生した。'),
    ],
    [
      '片方の市が分からないが、かけられた言葉が同じ',
      alert(null, '2026-11-30T08:00', '埼玉で小学女児らが男に追いかけられ、「お腹の辺りを蹴ってほしい」と声をかけられました。'),
      alert('春日部市', '2026-11-30T07:40', '小学生女児らが男に追いかけられ、「お腹の辺りを蹴ってほしい」などと声をかけられる事案が発生した。'),
    ],
  ])('%s', (_name, a, b) => {
    expect(isSameIncident(a, b)).toBe(true)
    expect(isSameIncident(b, a)).toBe(true)
  })
})

describe('isSameIncident: 別の事案(まとめると、新しい事案が誰にも知らされない)', () => {
  const CAR = '女子小学生が白色のワンボックスカーにつきまとわれる事案が発生したもの。'
  const GIRL = '下校中の小学生女児が、見知らぬ男に声をかけられる事案が発生した。'
  const HIGHWAY = '下校中の女子生徒が、白い車を運転する男から「高速道路どこにある。お菓子あげるから教えて」と声をかけられました。'
  it.each<[string, ComparableAlert, ComparableAlert]>([
    ['県が違う', SHOULDER.city, { ...SHOULDER.city, prefecture: '岐阜県' }],
    ['市が違う(実際にあった、となりの市どうし)', alert('上越市', '2026-11-30T06:30', CAR), alert('妙高市', '2026-11-30T06:30', CAR)],
    ['区が違う', alert('名古屋市西区', '2026-12-10T07:20', GIRL), alert('名古屋市南区', '2026-12-10T07:20', GIRL)],
    ['市の欄は同じで、文の中の区が違う', alert('横浜市', '2026-12-10T07:00', `横浜市南区の路上で、${GIRL}`), alert('横浜市', '2026-12-10T07:00', `横浜市緑区の路上で、${GIRL}`)],
    ['文の中の町が違う', alert('川越市', '2026-12-01T08:00', `川越市下新河岸の路上で、${GIRL}`), alert('川越市', '2026-12-01T08:00', `川越市新宿町6丁目の路上で、${GIRL}`)],
    ['同じ言葉でも、どちらも分まで分かっていて時刻が違う(同じ日に続けて声をかけている)', alert('東根市', '2026-12-15T07:05', HIGHWAY), alert('東根市', '2026-12-15T07:50', HIGHWAY)],
    ['同じ言葉でも、36時間より離れている(別の日にまた声をかけている)', alert('東根市', '2026-12-15T07:05', HIGHWAY), alert('東根市', '2026-12-17T06:00', HIGHWAY)],
    [
      'かけられた言葉が違う(実際に同じ日にあった)',
      alert('名古屋市千種区', '2026-12-21T15:00', '路上で、自転車に乗った男が帰宅途中の女子生徒らに対して「ちょっとお姉さん」などと声をかける事案が発生した。'),
      alert('名古屋市', '2026-12-21T08:40', '帰宅途中の女子生徒らに、見知らぬ男が「2人？」などと声をかける事案が発生しました。'),
    ],
    [
      'かけられた言葉だけが違う',
      alert('名古屋市', '2026-12-21T08:00', '帰宅途中の女子生徒らに、見知らぬ男が「ちょっとお姉さん」などと声をかける事案が発生しました。'),
      alert('名古屋市', '2026-12-21T08:00', '帰宅途中の女子生徒らに、見知らぬ男が「2人？」などと声をかける事案が発生しました。'),
    ],
    ['学校の段階が違う', alert('朝霞市', '2026-12-10T07:20', GIRL), alert('朝霞市', '2026-12-10T07:20', GIRL.replace('小学生女児', '女子中学生'))],
    ['性別が違う', alert('朝霞市', '2026-12-10T07:20', GIRL), alert('朝霞市', '2026-12-10T07:20', GIRL.replace('女児', '男児'))],
    ['決まり文句が重なるだけで、時刻が違う', alert('川口市', '2026-12-10T07:20', GIRL), alert('川口市', '2026-12-11T08:00', GIRL)],
    [
      '短い言葉が同じだけで、時刻が違う',
      alert('川口市', '2026-12-10T07:20', '小学生が、公園で男に「どこ行くの」と声をかけられた。'),
      alert('川口市', '2026-12-11T08:00', '小学生女児が、車に乗った男から「どこ行くの」と声をかけられる事案が発生した。'),
    ],
    ['中身がほとんどなく、同じとも違うとも言えない', alert('厚別区', '2026-12-01T01:00', 'つきまとい事案が発生しました。'), alert('厚別区', '2026-11-30T09:00', 'つきまとい事案が発生しました。')],
  ])('%s', (_name, a, b) => {
    expect(isSameIncident(a, b)).toBe(false)
    expect(isSameIncident(b, a)).toBe(false)
  })
})

describe('planAlerts', () => {
  const other = alert('半田市', '2026-12-21T05:10', '公園で遊んでいた男児が、男に腕をつかまれる事案が発生した。')

  it('保存済みの事案は保存せず、新しい事案だけを、届いた順のまま残す', () => {
    const last = alert('岡崎市', '2026-12-21T06:10', '路上で、女子高校生が自転車の男に後ろから体を触られた。')
    const result = planAlerts([other, SHOULDER.ward, last], [stored('a1', SHOULDER.ward)])
    expect(result.fresh).toEqual([other, last])
    expect(result.duplicates).toEqual([{ of: 'a1', alert: SHOULDER.ward }])
    expect(result.completions).toEqual([])
  })

  it('「名古屋市」で保存した事案の区があとから分かったら、市区町村だけを書き足す', () => {
    const before = stored('a1', { ...SHOULDER.city, source_url: 'https://example.com/first' })
    const result = planAlerts([{ ...SHOULDER.ward, source_url: 'https://example.com/later' }], [before])
    expect(result.fresh).toEqual([])
    expect(result.completions).toEqual([{ ...before, city: '名古屋市千種区' }])
  })

  it('保存した事案に市区町村や出典がなければ書き足し、くわしい方を粗い方で上書きしない', () => {
    const nowhere = stored('a1', { ...SHOULDER.ward, city: null, description: '小学生女児が男に「お腹の辺りを蹴ってほしい」と声をかけられた。' })
    const found = alert('春日井市', '2026-12-21T04:00', '小学生女児らが男に「お腹の辺りを蹴ってほしい」と声をかけられた。', { source_url: 'https://example.com/news' })
    expect(planAlerts([found], [nowhere]).completions).toEqual([{ ...nowhere, city: '春日井市', source_url: 'https://example.com/news' }])

    const result = planAlerts([{ ...SHOULDER.city, city: '名古屋市' }], [stored('a2', SHOULDER.ward)])
    expect(result).toMatchObject({ fresh: [], completions: [] })
    // 市が分からない事案は、保存の前に空の文字になっている
    expect(planAlerts([{ ...found, city: '', source_url: null }], [nowhere])).toMatchObject({ fresh: [], completions: [] })
  })

  it('相手の特徴が付いたくわしい文が届いたら、説明と出典をそちらに替える。少し違うだけの文では替えない', () => {
    const time = '2026-12-18T23:25'
    const before = stored('a1', alert('名古屋市', time, '12月19日午前8時25分頃、名古屋市名東区藤が丘地内の路上で、男が女子生徒等に対して声を掛ける事案が発生。', { source_url: 'https://example.com/first' }))
    const fuller = alert('名古屋市名東区', time, '名東区藤が丘の路上で、男が女子生徒等に声を掛ける事案が発生。男は60歳位、黒色上衣と黒色野球帽を着用していた。', { source_url: 'https://example.com/later' })
    expect(planAlerts([fuller], [before]).completions).toEqual([{ ...before, ...fuller }])
    expect(planAlerts([{ ...fuller, source_url: null }], [before]).completions).toEqual([{ ...before, ...fuller, source_url: 'https://example.com/first' }])
    // くわしい方が先に保存されていれば、何も変えない
    expect(planAlerts([before], [stored('a2', fuller)])).toMatchObject({ fresh: [], completions: [] })
  })

  it('区が分かった事案に、別の区の事案をまとめない', () => {
    const text = '下校中の女子中学生が男から声をかけられる事案が発生した。'
    const south = alert('新潟市南区', '2026-11-30T08:30', text)
    const east = alert('新潟市東区', '2026-11-30T08:30', text)
    const result = planAlerts([south, east], [stored('a1', alert('新潟市', '2026-11-30T08:30', text))])
    expect(result.completions).toHaveLength(1)
    expect([result.completions[0].city, result.fresh[0].city].sort()).toEqual(['新潟市南区', '新潟市東区'].sort())
  })

  it('一度に届いた中の重なりは、場所のくわしい方を残す', () => {
    const result = planAlerts([SHOULDER.city, other, SHOULDER.ward], [])
    expect(result.fresh).toEqual([other, SHOULDER.ward])
    expect(result.duplicates).toEqual([{ of: 'new', alert: SHOULDER.city }])
  })

  it('通知しない種類で保存した事案が、通知する種類で届いたら、まとめない(通知が消えないように)', () => {
    const quiet = { ...SHOULDER.city, category: 'following' }
    expect(planAlerts([SHOULDER.ward], [stored('a1', quiet)]).fresh).toEqual([SHOULDER.ward])
    expect(planAlerts([{ ...SHOULDER.ward, category: 'following' }], [stored('a1', SHOULDER.city)]).fresh).toEqual([])
  })
})

describe('comparisonRange', () => {
  it('集めた事案の都道府県と、いちばん古い・新しい発生時刻の前後36時間を返す', () => {
    expect(comparisonRange([SHOULDER.city, SHOULDER.ward, { ...SHOULDER.city, prefecture: '東京都', occurred_at: '2026-12-22T03:15:00.000Z' }])).toEqual({
      prefectures: ['愛知県', '東京都'], from: '2026-12-19T15:15:00.000Z', to: '2026-12-23T15:15:00.000Z',
    })
  })
})
