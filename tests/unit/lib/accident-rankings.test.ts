import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { areaName, isWholeCity, parseAreaIndex, placeFilePath, searchAreas, townsAround } from '@/lib/accidents/areas'
import { explorerPath, placeSharePath, readExplorerState } from '@/lib/accidents/explorer-url'
import { countedCircle, NUMBERED_PLACES, placePoints, startingBounds } from '@/lib/accidents/place-map-data'
import { borderLabel, conditionLabels, junctionLabel, listHeadline, placeStats, placeSubtitle, placeTitle, roughMeters, routeLabel, walkingTips } from '@/lib/accidents/place-text'
import { accidentOf, decodeRecords, DEFAULT_FILTERS, matchingRecords, metersBetween, parsePlaceFile, parseSinglesFile, rankPlaces, type AccidentPlace } from '@/lib/accidents/places'
import { accidentPlaceFile, encodeAccident, placeRow } from '../../fixtures/accident-places'

const parse = (overrides: Parameters<typeof accidentPlaceFile>[0] = {}) => parsePlaceFile(accidentPlaceFile(overrides))
const query = (search: string) => readExplorerState(new URLSearchParams(search))

describe('事故の記録の読み取り', () => {
  it('build.py と同じ並びで、1件ごとの条件を読む', () => {
    // 2025年17時台・歩行者・死亡・人対車両・暗い・雨・信号あり・交差点・0〜24歳・平日
    const bits = (6 << 18) | (17 << 13) | (1 << 12) | (1 << 10) | (1 << 7) | (1 << 5) | (1 << 4) | (1 << 3) | (1 << 2)
    // 同じ事故を Python で書き出した文字列(tests/scripts/test_accident_places.py)
    expect(Array.from(decodeRecords('GjS8AAEB'))).toEqual([bits, (1 << 8) | 1])
    expect(accidentOf(bits)).toEqual({ year: 2025, hour: 17, pedestrian: true, bicycle: false, fatal: true, type: 'person', dark: true, weather: 'rain', signal: true, intersection: true, dayOff: false })
    expect(Array.from(decodeRecords(encodeAccident({ year: 2025, hour: 17, pedestrian: true, fatal: true, dark: true, rain: true, signal: true }))).map(accidentOf)[0]).toMatchObject({ year: 2025, hour: 17, pedestrian: true, fatal: true, dark: true, weather: 'rain', signal: true })
  })

  it('長さや文字がおかしい記録・形の違うファイルは、0件にせずエラーにする', () => {
    expect(() => decodeRecords('AAA')).toThrow()
    expect(() => decodeRecords('AA*A')).toThrow()
    expect(() => parsePlaceFile(null)).toThrow()
    expect(() => parsePlaceFile({ ...accidentPlaceFile(), places: [[1, 2, 3]] })).toThrow()
    expect(() => parsePlaceFile({ ...accidentPlaceFile(), total: '5' })).toThrow()
  })

  it('1件だけの場所のファイルを、位置と条件に戻す', () => {
    // 同じ2件を Python で書き出した文字列(tests/scripts/test_accident_places.py)
    const file = { code: '08201', south: 3630000, west: 14040000, spots: 'AAAAAAAAEBB-MBaxGjS8' }
    expect(parseSinglesFile(file)).toEqual([
      { latitude: 36.3, longitude: 140.4, bits: decodeRecords('AAEB')[0] },
      { latitude: 36.38076, longitude: 140.45809, bits: decodeRecords('GjS8')[0] },
    ])
    expect(parseSinglesFile({ code: '47375', south: 0, west: 0, spots: '' })).toEqual([])
    for (const broken of [null, { ...file, spots: 'AAA' }, { ...file, spots: 'AAAAAAAA*B' }, { ...file, south: '3630000' }]) expect(() => parseSinglesFile(broken)).toThrow()
  })
})

describe('条件ごとの順位', () => {
  const file = parse()

  it('件数の多い順に並べ、1から続きの番号をつける', () => {
    const ranked = rankPlaces(file.places, DEFAULT_FILTERS)
    expect(ranked.map(({ place, count, number }) => [place.junction ?? place.town, count, number])).toEqual([['大工町', 4, 1], ['酒門町', 3, 2], ['見川町', 2, 3]])
  })

  it('だれ・いつ・期間・死亡・場所の種類で数え直し、0件の場所は出さない', () => {
    const counts = (filters: Partial<typeof DEFAULT_FILTERS>) => rankPlaces(file.places, { ...DEFAULT_FILTERS, ...filters }).map(({ place, count }) => [place.junction ?? place.town, count])
    expect(counts({ participant: 'pedestrian' })).toEqual([['酒門町', 2], ['大工町', 1]])
    expect(counts({ participant: 'bicycle' })).toEqual([['大工町', 2]])
    expect(counts({ time: 'morning' })).toEqual([['大工町', 1], ['酒門町', 1]])
    expect(counts({ time: 'night' })).toEqual([['大工町', 1]])
    expect(counts({ period: 'recent' })).toEqual([['酒門町', 2], ['大工町', 1]])
    expect(counts({ fatalOnly: true })).toEqual([['大工町', 1]])
    expect(counts({ scope: 'road' })).toEqual([['見川町', 2]])
    expect(counts({ participant: 'pedestrian', time: 'afternoon', fatalOnly: true })).toEqual([])
  })

  it('登校・下校は、土日祝をのぞいて数える', () => {
    const places = parse({ places: [placeRow(3638076, 14045809, 1, 0, 0, 0, [{ hour: 7 }, { hour: 8, dayOff: true }, { hour: 15, dayOff: true }, { hour: 17, dayOff: true }])] }).places
    const count = (time: 'morning' | 'afternoon' | 'evening') => rankPlaces(places, { ...DEFAULT_FILTERS, time })[0]?.count ?? 0
    expect([count('morning'), count('afternoon'), count('evening')]).toEqual([1, 0, 1])
    expect(placeStats(matchingRecords(places[0], DEFAULT_FILTERS), []).school).toBe(1)
  })

  it('1件だけの場所は「死亡事故だけ」のときに出す。事故が少ない町では、いつも出す', () => {
    const rows = [placeRow(3638076, 14045809, 1, 0, 0, 0, [{}, {}]), placeRow(3639000, 14046000, 0, 0, 1, -1, [{ fatal: true }]), placeRow(3639500, 14046000, 0, 0, 2, -1, [{}])]
    const counts = (overrides: Record<string, unknown>, fatalOnly = false) => rankPlaces(parse({ places: rows, ...overrides }).places, { ...DEFAULT_FILTERS, fatalOnly }).map(({ place, count }) => [place.town, count])
    expect(counts({})).toEqual([['大工町2丁目', 2]])
    expect(counts({}, true)).toEqual([['酒門町', 1]])
    expect(counts({ few: 1 })).toEqual([['大工町2丁目', 2], ['酒門町', 1], ['見川町', 1]])
  })

  it('いちばん多い場所でも1件なら「多い」と言わない', () => {
    expect(listHeadline('水戸市', { ...DEFAULT_FILTERS, participant: 'pedestrian' }, 5)).toBe('水戸市で歩行者の事故が多い場所')
    expect(listHeadline('水戸市', { ...DEFAULT_FILTERS, fatalOnly: true }, 1)).toBe('水戸市で死亡事故が起きた場所')
    expect(conditionLabels({ participant: 'bicycle', time: 'morning', period: 'recent', fatalOnly: true, scope: 'all' })).toEqual(['自転車', '平日の朝7〜8時台', '2023〜2025年', '死亡事故'])
    expect(conditionLabels(DEFAULT_FILTERS)).toEqual([])
  })

  it('同じ件数なら、条件をつけない件数の多い方を先にする', () => {
    expect(rankPlaces(file.places, { ...DEFAULT_FILTERS, time: 'morning' }).map(({ place }) => place.junction)).toEqual(['大工町', '酒門町'])
  })
})

describe('場所の名前', () => {
  const place = (overrides: Partial<AccidentPlace>): AccidentPlace => ({ ...parse().places[2], ...overrides })

  it('交差点名・目じるし・町名の順で呼び、同じ言葉を重ねない', () => {
    expect(placeTitle(place({ junction: '大工町' }))).toBe('大工町交差点')
    expect(junctionLabel('浜田十字路')).toBe('浜田十字路')
    expect(junctionLabel('東', 'crossing')).toBe('東踏切')
    expect(placeTitle(place({ hint: { junction: '瀬田', direction: 7, meters: 36 } }))).toBe('瀬田交差点の北西 約40m')
    expect(placeTitle(place({ hint: { junction: '駿河台下', direction: 7, meters: 89 }, town: '神田神保町1丁目', kind: 'intersection' }))).toBe('神田神保町1丁目の交差点')
    expect(placeTitle(place({ hint: null, town: '', kind: 'road' }))).toBe('水戸市の道路')
  })

  it('「見川町の交差点」が、近くの「見川町交差点」とまぎれないように目じるしで呼ぶ', () => {
    expect(placeTitle(place({ town: '見川町', kind: 'intersection', hint: { junction: '見川町', direction: 5, meters: 187 } }))).toBe('見川町交差点の南西 約200m')
  })

  it('町名・国道・目じるし・となりの市区町村を添える', () => {
    const named = place({ junction: '大原', town: '大原2丁目', route: 200, area: { code: '13112', name: '世田谷区' }, borders: [{ code: '13115', name: '杉並区' }] })
    expect(placeSubtitle(named, '13112')).toBe('大原2丁目・国道20号')
    expect(placeSubtitle(named, '13115')).toBe('世田谷区大原2丁目・国道20号')
    expect(borderLabel(named)).toBe('杉並区との境')
    expect(borderLabel(place({}))).toBe('')
    expect(routeLabel(501)).toBe('国道50号バイパス')
    expect([roughMeters(4), roughMeters(36), roughMeters(187), roughMeters(1040)]).toEqual(['約10m', '約40m', '約200m', '約1.0km'])
  })
})

describe('場所のくわしい件数', () => {
  it('時刻・年・登下校の時間などを数える', () => {
    const [place] = parse().places
    const stats = placeStats(matchingRecords(place, DEFAULT_FILTERS), [2019, 2020, 2021, 2022, 2023, 2024, 2025])
    expect(stats).toMatchObject({ total: 4, pedestrian: 1, bicycle: 2, fatal: 1, school: 2 })
    expect(stats.byHour[7]).toBe(1)
    expect(stats.byYear.reduce((sum, { count }) => sum + count, 0)).toBe(4)
  })

  it('件数が少ない場所では「多い」と言わず、いつでも役に立つ動作だけを出す', () => {
    const place = parse().places[1]
    const tips = walkingTips(place, placeStats(matchingRecords(place, DEFAULT_FILTERS), [2025]))
    expect(tips).toHaveLength(2)
    expect(tips.join('')).not.toContain('件あります')
  })

  it('絞っているときのヒントは、何の件数かを書く', () => {
    const place = parse({ places: [placeRow(3638076, 14045809, 1, 0, 0, 0, [{ dark: true }, { dark: true }, { dark: true }, {}, {}])] }).places[0]
    const stats = placeStats(matchingRecords(place, DEFAULT_FILTERS), [])
    expect(walkingTips(place, stats)[0]).toMatch(/^暗い時間の事故が3件あります/)
    expect(walkingTips(place, stats, true)[0]).toMatch(/^この場所のすべての事故では、暗い時間の事故が3件あります/)
  })

  it('信号のある事故が1件もない交差点に「青信号」と言わない', () => {
    const tips = (signal: boolean) => {
      const place = parse({ places: [placeRow(3638076, 14045809, 1, 0, 0, 0, [{ signal }, { signal }])] }).places[0]
      return walkingTips(place, placeStats(matchingRecords(place, DEFAULT_FILTERS), [])).join('')
    }
    expect(tips(true)).toContain('青信号でも')
    expect(tips(false)).not.toContain('青信号')
    expect(tips(false)).toContain('車が止まったのを見て')
  })
})

describe('URL', () => {
  it('紹介ページや前のリンクの書き方を読む', () => {
    expect(query('prefecture=13&municipality=13209&participant=pedestrian&view=map')).toEqual({ area: { prefecture: '13', municipality: '13209' }, filters: { ...DEFAULT_FILTERS, participant: 'pedestrian' }, placeId: '' })
    expect(query('prefecture=08&municipality=08201&from=2023&to=2025&severity=fatal&kind=road&version=x&offset=20').filters).toEqual({ participant: 'all', time: 'all', period: 'recent', fatalOnly: true, scope: 'road' })
  })

  it('おかしな値は無視して、画面を開く', () => {
    expect(query('prefecture=99&municipality=13101&participant=dog&time=xx&place=<script>')).toEqual({ area: { prefecture: '', municipality: '' }, filters: DEFAULT_FILTERS, placeId: '' })
    expect(query('prefecture=08&municipality=13101').area.municipality).toBe('')
  })

  it('選んだ状態を書き、読み直すと同じになる', () => {
    const state = query('prefecture=22&municipality=22130&participant=bicycle&time=afternoon&period=recent&severity=fatal&kind=intersection&place=3638076-14045809')
    expect(readExplorerState(new URL(explorerPath(state), 'https://example.test').searchParams)).toEqual(state)
    expect(explorerPath(query(''))).toBe('/accidents')
    expect(placeSharePath(parse().places[0])).toBe('/accidents?prefecture=08&municipality=08201&place=3638076-14045809')
  })

  it('送ったリンクを開くと、必ずその場所が一覧に出る', () => {
    const single = [placeRow(3634082, 14048151, 0, 0, 1, -1, [{ fatal: true }])]
    const quietNeighbor = { places: [placeRow(4371581, 14247446, 0, 0, 0, -1, [{}])], areas: [['01204', '旭川市']], code: '01458', name: '東川町', few: 1 }
    const files = [parse(), parse({ places: single }), parse(quietNeighbor)]
    for (const file of files) for (const place of file.places) {
      const opened = readExplorerState(new URL(placeSharePath(place), 'https://example.test').searchParams)
      expect(opened.area.municipality).toBe(file.summary.code)
      expect(rankPlaces(file.places, opened.filters).map((ranked) => ranked.place.id)).toContain(opened.placeId)
    }
    expect(placeSharePath(files[1].places[0])).toContain('severity=fatal')
    // 都道府県の一覧から送るときは、その場所の町で開く
    expect(placeSharePath(parse({ code: '08', name: '茨城県', spots: 900 }).places[0])).toContain('municipality=08201')
  })
})

describe('市区町村の一覧', () => {
  const index = parseAreaIndex({
    prefectures: [['08', '茨城県', 'いばらきけん', 9], ['13', '東京都', 'とうきょうと', 9], ['22', '静岡県', 'しずおかけん', 9], ['34', '広島県', 'ひろしまけん', 9]],
    cities: [['22130', '浜松市', 'はままつし', 100]],
    towns: [['08201', '水戸市', 'みとし', 50, [36300, 140380, 36420, 140560]], ['13206', '府中市', 'ふちゅうし', 30, 0], ['22138', '浜松市中央区', 'はままつしちゅうおうく', 80, 0], ['34208', '府中市', 'ふちゅうし', 3, 0]],
  })

  it('漢字・ひらがな・カタカナ・都道府県名つきでさがせる。同じ名前は件数の多い方を先にする', () => {
    const names = (text: string) => searchAreas(index, text).map(({ name, prefectureName }) => `${prefectureName}${name}`)
    expect(names('水戸')).toEqual(['茨城県水戸市'])
    expect(names('みと')).toEqual(['茨城県水戸市'])
    expect(names('ミト')).toEqual(['茨城県水戸市'])
    expect(names('ふちゅう')).toEqual(['東京都府中市', '広島県府中市'])
    expect(names('広島県府中')).toEqual(['広島県府中市'])
    expect(names('はままつ')).toEqual(['静岡県浜松市', '静岡県浜松市中央区'])
    expect(names('　')).toEqual([])
  })

  it('実際の一覧のどの市区町村も、正式な名前・よみで見つかる(「茅ヶ崎市」「南アルプス市」など)', () => {
    const raw = JSON.parse(readFileSync('public/data/accidents/areas.json', 'utf8')) as { towns: [string, string, string][] }
    const real = parseAreaIndex(raw)
    expect(raw.towns.length).toBeGreaterThan(1800)
    const missing = raw.towns.filter(([code, name, kana]) => [name, kana].some((text) => !searchAreas(real, text, 20).some(({ selection }) => selection.municipality === code)))
    expect(missing.map(([, name]) => name)).toEqual([])
    expect(searchAreas(real, '茅ケ崎')[0].name).toBe(searchAreas(real, '茅ヶ崎')[0].name)
  })

  it('範囲ごとのファイルと名前を選ぶ', () => {
    expect(isWholeCity('22130')).toBe(true)
    expect([placeFilePath({ prefecture: '', municipality: '' }), placeFilePath({ prefecture: '08', municipality: '' }), placeFilePath({ prefecture: '08', municipality: '08201' }), placeFilePath({ prefecture: '22', municipality: '22130' })])
      .toEqual(['/data/accidents/regions/jp.json', '/data/accidents/regions/08.json', '/data/accidents/towns/08201.json', '/data/accidents/regions/22130.json'])
    expect(areaName(index, { prefecture: '22', municipality: '22130' })).toBe('浜松市')
    expect(areaName(null, { prefecture: '', municipality: '' })).toBe('全国')
  })

  it('地点のまわりにかかる町だけを選ぶ', () => {
    expect(townsAround(index, { latitude: 36.38, longitude: 140.45 }, 1000)).toEqual(['08201'])
    expect(townsAround(index, { latitude: 36.425, longitude: 140.45 }, 1000)).toEqual(['08201'])
    expect(townsAround(index, { latitude: 36.45, longitude: 140.45 }, 1000)).toEqual([])
  })
})

describe('地図', () => {
  it('番号つきの場所が入る範囲と、半径30mの円を作る', () => {
    const ranked = rankPlaces(parse().places, DEFAULT_FILTERS)
    expect(startingBounds([])).toBeNull()
    expect(startingBounds(ranked)).toEqual([[140.41837, 36.34082], [140.48151, 36.38076]])
    expect(NUMBERED_PLACES).toBeGreaterThanOrEqual(10)
    expect(placePoints(ranked).features[0].properties).toMatchObject({ id: '3638076-14045809', number: 1, count: 4 })
    const [ring] = countedCircle(ranked[0].place).geometry.coordinates
    for (const [longitude, latitude] of ring) expect(metersBetween(ranked[0].place, { latitude, longitude })).toBeCloseTo(30, 0)
  })
})
