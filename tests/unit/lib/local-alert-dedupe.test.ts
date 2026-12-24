// @vitest-environment node
// 「同じ事案」の例は、2026年11〜12月に本番で実際に二重に保存され、2回通知されていたもの(公開された防犯情報)
import { describe, expect, it } from 'vitest'

import { comparisonRange, isSameIncident, planAlerts as plan, type ComparableAlert, type StoredAlert } from '@/lib/local-alert-dedupe'
import { shouldNotifyAlert } from '@/lib/push-notifications/notify-local-alert'

/** 保存の時刻は、省くと月末。どちらも起きたあとなので、「保存したあとに起きた」の決まりは効かない */
const alert = (city: string | null, occurred_at: string, description: string, rest: Partial<ComparableAlert> = {}): ComparableAlert => ({
  prefecture: '愛知県', city, category: 'voice_call', description, source_url: null, occurred_at: `2026-${occurred_at}:00.000Z`, created_at: '2026-12-31T00:00:00.000Z', ...rest,
})
/** 発生時刻が分からず、集めた時刻(保存の1分前)が入った事案 */
const unknownTime = (city: string | null, collected_at: string, description: string): ComparableAlert =>
  alert(city, collected_at, description, { created_at: `2026-${collected_at}:58.000Z` })
/** 次の回(3時間後)に集めたもの。「1回に集めた中で時刻が違えば別」の決まりが効かないようにする */
const nextRun = (base: ComparableAlert): ComparableAlert => (base.created_at === '2026-12-31T00:00:00.000Z' ? { ...base, created_at: '2026-12-31T03:00:00.000Z' } : base)
const stored = (id: string, base: ComparableAlert): StoredAlert => ({ id, ...base })
const planAlerts = (incoming: ComparableAlert[], saved: StoredAlert[]) => plan(incoming, saved, shouldNotifyAlert)

const TOUCHED = '公園で、下校中の女子中学生2人が、自転車に乗った20代くらいの見知らぬ男に体を触られる事案が発生した。'
const HIGHWAY = '下校中の女子生徒が、白い車を運転する男から「高速道路どこにある。お菓子あげるから教えて」と声をかけられました。'
const PEEPED = '帰宅途中の女性が、男に「俺の下半身を見ていただろう」と声をかけられる事案が発生しました。'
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
      '同じ日で時刻だけが違い、めずらしい言葉が同じ',
      alert('東根市', '12-15T07:05', '徒歩で下校中の女子生徒が、白色の車を運転する男から「高速道路どこにある。お菓子あげるから教えて」などと声を掛けられました。'),
      alert('東根市', '12-15T03:00', HIGHWAY),
    ],
    ['日本時間では同じ日(世界時では前の日と次の日)', alert('東根市', '12-14T22:00', HIGHWAY), alert('東根市', '12-15T03:00', HIGHWAY)],
    [
      '時刻が分からず、翌日の「集めた時刻」が入ったもの',
      { ...alert('半田市', '12-19T13:50', PEEPED), created_at: '2026-12-20T09:01:00.000Z' },
      unknownTime('半田市', '12-20T12:00', '帰宅途中の女性に、男が「俺の下半身を見ていただろう」などと卑わいな声をかける事案が発生しました。'),
    ],
    [
      '時刻が分からない事案の文に、もう片方と同じ日付がある',
      { ...alert('半田市', '12-19T13:50', PEEPED), created_at: '2026-12-20T09:01:00.000Z' },
      unknownTime('半田市', '12-20T12:00', `12月19日、${PEEPED}`),
    ],
  ])('%s', (_name, a, b) => {
    expect(isSameIncident(a, nextRun(b))).toBe(true)
    expect(isSameIncident(nextRun(b), a)).toBe(true)
  })
})

describe('isSameIncident: 別の事案(まとめると、新しい事案が誰にも知らされない)', () => {
  const CAR = '女子小学生が白色のワンボックスカーにつきまとわれる事案が発生したもの。'
  const CAMERA = '下校中の小学生女児が一眼レフカメラを持った男に写真を撮られたもの。'
  const SPAT = '路上において自転車に乗った男が通行中の児童に唾を吐きかける事案が発生した。'
  it.each<[string, ComparableAlert, ComparableAlert]>([
    ['県が違う', SHOULDER.city, { ...SHOULDER.ward, prefecture: '岐阜県' }],
    ['市が違う(実際にあった、となりの市どうし)', alert('上越市', '11-30T06:30', CAR), alert('妙高市', '11-30T06:30', CAR)],
    ['区が違う', { ...SHOULDER.ward, city: '名古屋市西区' }, SHOULDER.ward],
    ['片方の市が分からない', { ...SHOULDER.city, city: null }, SHOULDER.ward],
    ['どちらも市が分からない', { ...SHOULDER.city, city: null }, { ...SHOULDER.ward, city: '' }],
    ['文の中の区が違う', alert('名古屋市', '12-21T03:15', `名古屋市西区の路上で、${SHOULDER.city.description}`), SHOULDER.ward],
    ['文の途中の区が違う', alert('名古屋市', '12-21T03:15', '集団下校中の小学生に、西区内の路上で、見知らぬ男が連続で肩をぶつける事案が発生した。'), SHOULDER.ward],
    ['日時のあとに書かれた区が違う', alert('名古屋市', '12-21T03:15', `12月21日、午後0時15分頃、西区栄生町の路上で、${SHOULDER.city.description}`), SHOULDER.ward],
    ['文の中の町が違う', alert('名古屋市', '12-21T03:15', `名古屋市千種区今池1丁目の路上で、${SHOULDER.city.description}`), alert('名古屋市千種区', '12-21T03:15', `名古屋市千種区本山町の路上で、${SHOULDER.ward.description}`)],
    ['区の名前のすぐあとの町が違う', alert('名古屋市', '12-21T03:15', `名古屋市千種区今池で、${SHOULDER.city.description}`), alert('名古屋市千種区', '12-21T03:15', `名古屋市千種区本山町で、${SHOULDER.ward.description}`)],
    ['市の名前を書かず、町の名前から始まる文で、町が違う', alert('名古屋市', '12-21T03:15', `今池の路上で、${SHOULDER.city.description}`), alert('名古屋市千種区', '12-21T03:15', `東今池の路上で、${SHOULDER.ward.description}`)],
    ['文の途中の町が違う', alert('名古屋市', '12-21T03:15', '集団下校中の小学生に、今池の路上で、見知らぬ男が連続で肩をぶつける事案が発生した。'), alert('名古屋市千種区', '12-21T03:15', '集団下校中の小学生に、本山町の路上で、見知らぬ男が連続で肩をぶつける事案が発生した。')],
    ['公園の名前が違う', alert('名古屋市', '12-21T03:15', `白川公園で、${SHOULDER.city.description}`), alert('名古屋市千種区', '12-21T03:15', `鶴舞公園で、${SHOULDER.ward.description}`)],
    ['丁目が違う', alert('名古屋市', '12-21T03:15', `今池1丁目の路上で、${SHOULDER.city.description}`), alert('名古屋市千種区', '12-21T03:15', `今池5丁目の路上で、${SHOULDER.ward.description}`)],
    ['札幌市などの「条」が違う', alert('札幌市', '12-21T03:15', `札幌市北区北7条西4丁目の路上で、${SHOULDER.city.description}`), alert('札幌市北区', '12-21T03:15', `札幌市北区北24条西4丁目の路上で、${SHOULDER.ward.description}`)],
    ['文が同じでも、翌日の同じ時刻(毎時0分)', alert('知立市', '12-23T07:00', SPAT), alert('知立市', '12-24T07:00', SPAT)],
    ['文が同じでも、同じ日の違う時刻。防犯情報は決まり文句が多い', alert('八王子市', '12-16T05:20', CAMERA), alert('八王子市', '12-16T07:00', CAMERA)],
    ['めずらしい言葉が同じでも、ひと月前の同じ日付', alert('東根市', '11-15T07:00', HIGHWAY), alert('東根市', '12-15T07:50', HIGHWAY)],
    ['めずらしい言葉が同じでも、翌日', alert('東根市', '12-15T07:00', HIGHWAY), alert('東根市', '12-16T07:50', HIGHWAY)],
    ['めずらしい言葉が同じでも、日本時間では翌日(世界時では同じ日)', alert('東根市', '12-15T13:00', HIGHWAY), alert('東根市', '12-15T16:00', HIGHWAY)],
    ['めずらしい言葉が同じでも、どちらも分まで分かっていて時刻が違う(続けて声をかけている)', alert('東根市', '12-15T07:05', HIGHWAY), alert('東根市', '12-15T07:50', HIGHWAY)],
    ['めずらしい言葉が同じでも、片方を保存したあとに起きた', alert('東根市', '12-15T05:05', HIGHWAY, { created_at: '2026-12-15T06:00:25.000Z' }), alert('東根市', '12-15T08:00', HIGHWAY)],
    ['時刻が分からない事案を集めたあとに起きた', unknownTime('東根市', '12-15T06:00', HIGHWAY), alert('東根市', '12-15T08:20', HIGHWAY)],
    ['時刻が分からない事案の文に、もう片方の翌日の日付がある', alert('東根市', '12-15T07:05', HIGHWAY, { created_at: '2026-12-15T21:01:00.000Z' }), unknownTime('東根市', '12-16T09:00', `12月16日、${HIGHWAY}`)],
    ['時刻が違い、片方は区が分からない', alert('名古屋市', '12-15T07:00', HIGHWAY), alert('名古屋市西区', '12-15T06:20', HIGHWAY)],
    ['時刻が分からない事案より、36時間より前に起きた', alert('東根市', '12-13T07:05', HIGHWAY), unknownTime('東根市', '12-15T00:00', HIGHWAY)],
    [
      '時刻の代わりに、その日の終わり(23:59:59)が入ったもの。分まで同じ時刻とはみなさない',
      { ...SHOULDER.city, occurred_at: '2026-12-20T14:59:59.000Z' }, { ...SHOULDER.ward, occurred_at: '2026-12-20T14:59:59.000Z' },
    ],
    ['時刻が分からない事案どうし。文が同じだけでは決めない', unknownTime('名古屋市', '12-21T03:00', SHOULDER.city.description), unknownTime('名古屋市千種区', '12-21T03:00', SHOULDER.city.description)],
    ['かけられた言葉が短くて、時刻が違う', alert('川口市', '12-10T07:20', '小学生が、公園で男に「どこ行くの」と声をかけられた。'), alert('川口市', '12-10T08:00', '小学生が、公園で男に「どこ行くの」と声をかけられる事案が発生した。')],
    [
      'めずらしい言葉が同じでも、残りの文が違う',
      alert('川口市', '12-21T07:20', '小学生女児が男に腕をつかまれ、近くの「子ども110番の家」に逃げ込んだ。'),
      alert('川口市', '12-21T08:00', '刃物のようなものを持って歩いている男がいると、「子ども110番の家」に知らせがあった。'),
    ],
    [
      '分まで同じ時刻で、出だしが同じでも、残りの文が違う',
      alert('横浜市', '12-21T07:20', '帰宅途中の女子高校生が、外国人風の男に道を尋ねられ、地図を見せたところ、腕をつかまれて連れて行かれそうになる事案が発生した。'),
      alert('横浜市港北区', '12-21T07:20', '帰宅途中の女子高校生が、外国人風の男に腕をつかまれ、財布を出すように言われたため、大声を出して逃げ、近所の人に助けを求めた。'),
    ],
    [
      'かけられた言葉だけが違う',
      alert('名古屋市', '12-21T08:40', '帰宅途中の女子生徒らに、見知らぬ男が「ちょっとお姉さん」などと声をかける事案が発生しました。'),
      alert('名古屋市南区', '12-21T08:40', '帰宅途中の女子生徒らに、見知らぬ男が「2人？」などと声をかける事案が発生しました。'),
    ],
    [
      '毎時0分で同じ・短い言葉が同じでも、残りの文が違う',
      alert('横浜市', '12-21T07:00', '駅のホームで女子高校生が、スーツ姿の男に「かわいいね」と声をかけられ、体を触られた。'),
      alert('横浜市港北区', '12-21T07:00', '帰宅途中の女子高校生が、外国人風の男に「かわいいね」と声をかけられ、つきまとわれた。'),
    ],
  ])('%s', (_name, a, b) => {
    expect(isSameIncident(a, nextRun(b))).toBe(false)
    expect(isSameIncident(nextRun(b), a)).toBe(false)
  })

  it('1回に集めた中で時刻が違うものは、同じ言葉でも別の事案(AI が別の事案として並べている)', () => {
    const [first, second] = [alert('東根市', '12-15T07:00', HIGHWAY), alert('東根市', '12-15T07:40', HIGHWAY)]
    expect(isSameIncident(first, second)).toBe(false)
    expect(isSameIncident(first, nextRun(second))).toBe(true)
  })

  it.each<[string, string, string]>([
    ['学校の段階', '女子中学生', '女子高校生'],
    ['子どもと大人', '下校中の女子中学生', '帰宅途中の女性'],
    ['被害の子の性別', '女子中学生', '男子中学生'],
    ['登校と下校', '下校中', '登校中'],
    ['乗り物', '自転車', '白い乗用車'],
    ['相手の性別', '見知らぬ男', '見知らぬ女'],
    ['されたこと', '体を触られる', '声をかけられる'],
    ['場所の種類', '公園', 'マンション'],
    ['人数', '2人', '5人'],
    ['相手の年代', '20代', '60代'],
  ])('市も時刻も文もほぼ同じでも、中身が1つ食い違う: %s', (_name, word, other) => {
    const [city, ward] = [alert('名古屋市', '12-10T07:20', TOUCHED), alert('名古屋市西区', '12-10T07:20', TOUCHED)]
    expect(TOUCHED).toContain(word)
    expect(isSameIncident(city, ward)).toBe(true)
    expect(isSameIncident(city, { ...ward, description: TOUCHED.replace(word, other) })).toBe(false)
  })

  it.each<[string, string, string]>([
    ['文に書かれた日付', '12月10日、', '12月11日、'],
    ['文に書かれた時刻', '午後4時20分頃、', '午後5時頃、'],
    ['相手の年齢(もう1人の年齢は同じ)', '被害者は14歳、男は40歳位。', '被害者は14歳、男は60歳位。'],
    ['相手の年齢(歳と代)', '男は62歳。', '男は50代。'],
    ['相手の年齢(数字と言葉)', '男は20代。', '男は高齢。'],
    ['相手の人数(漢数字)', '男は二人組。', '男は四人組。'],
    ['午前と午後', '午前4時20分頃、', '午後4時20分頃、'],
    ['相手の身長', '男は身長170cm位。', '男は身長160cm位。'],
    ['相手の服の色', '男は黒色の上着。', '男は白色の上着。'],
    ['車の色(「白の」という書き方)', '男は白の軽自動車で逃げた。', '男は水色の軽自動車で逃げた。'],
    ['相手の持ち物', '男は刃物のようなものを持っていた。', '男は傘を持っていた。'],
    ['どちらにもある「声かけ」のほかに、されたこと', '声をかけられ、', '写真を撮られ、'],
    ['車の種類', '男は軽トラックで逃げた。', '男はワンボックスカーで逃げた。'],
    ['学年', '被害にあったのは1年生。', '被害にあったのは3年生。'],
  ])('両方に書き足された内容が食い違う: %s', (_name, one, other) => {
    const plain = TOUCHED.replace('2人', '').replace('20代くらいの', '')
    const [city, ward] = [alert('名古屋市', '12-10T07:20', `${one}${plain}`), alert('名古屋市西区', '12-10T07:20', `${one}${plain}`)]
    expect(isSameIncident(city, ward)).toBe(true)
    expect(isSameIncident(city, { ...ward, description: `${other}${plain}` })).toBe(false)
    // 片方に書かれていないことは、食い違いとはみなさない
    expect(isSameIncident(city, { ...ward, description: plain })).toBe(true)
  })

  it('「駐車場」「乗車」を、車のことと読まない', () => {
    const by = (vehicle: string) => TOUCHED.replace('自転車に乗った', `駐車場で${vehicle}に乗車した`)
    const [city, ward] = [alert('名古屋市', '12-10T07:20', by('バイク')), alert('名古屋市西区', '12-10T07:20', by('バイク'))]
    expect(isSameIncident(city, ward)).toBe(true)
    expect(isSameIncident(city, { ...ward, description: by('軽トラック') })).toBe(false)
  })

  it('大人の被害者を、相手の性別と読まない', () => {
    const by = (who: string) => `帰宅途中の女性が、見知らぬ${who}に腕をつかまれ、後をつけられる事案が発生した。`
    const [city, ward] = [alert('名古屋市', '12-10T07:20', by('男')), alert('名古屋市西区', '12-10T07:20', by('男'))]
    expect(isSameIncident(city, ward)).toBe(true)
    expect(isSameIncident(city, { ...ward, description: by('女') })).toBe(false)
  })

  it('書き方が違うだけの時刻と年齢は、食い違いとはみなさない', () => {
    const [city, ward] = [alert('名古屋市', '12-10T07:20', `午後4時20分頃、男は60代。${TOUCHED.replace('20代くらいの', '')}`), alert('名古屋市西区', '12-10T07:20', `16時20分頃、男は65歳位。${TOUCHED.replace('20代くらいの', '')}`)]
    expect(isSameIncident(city, ward)).toBe(true)
  })

  it('年代の幅が重なれば、食い違いとはみなさない。相手の言葉や、場所としての学校の名前からは、被害にあった子を読まない', () => {
    const [city, ward] = [alert('名古屋市', '12-10T07:20', TOUCHED), alert('名古屋市西区', '12-10T07:20', TOUCHED)]
    expect(isSameIncident(city, { ...ward, description: TOUCHED.replace('20代', '20〜30代') })).toBe(true)
    const near = (who: string, words: string) => `小学校付近の路上で、下校中の${who}が、見知らぬ男に「${words}」と声をかけられ、後をつけられる事案が発生した。`
    expect(isSameIncident({ ...city, description: near('女子中学生', '何年生') }, { ...ward, description: near('女子児童', '何年生') })).toBe(false)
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

  it('時刻が違う組をまとめても、保存済みの内容は変えない(まとめたのがまちがいだったとき、正しい情報まで壊さないため)', () => {
    const before = stored('a1', alert('東根市', '12-15T07:05', HIGHWAY))
    const later = nextRun(alert('東根市', '12-15T03:00', `${HIGHWAY}男は60歳位、黒色上衣と黒色野球帽を着用し、眼鏡をかけていた。`, { source_url: 'https://example.com/later' }))
    expect(planAlerts([later], [before])).toMatchObject({ fresh: [], completions: [] })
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
  it('集めた事案の都道府県と、いちばん古い・新しい発生時刻の前後36時間を返す', () => {
    expect(comparisonRange([SHOULDER.city, SHOULDER.ward, { ...SHOULDER.city, prefecture: '東京都', occurred_at: '2026-12-22T03:15:00.000Z' }])).toEqual({
      prefectures: ['愛知県', '東京都'], from: '2026-12-19T15:15:00.000Z', to: '2026-12-23T15:15:00.000Z',
    })
  })
})
