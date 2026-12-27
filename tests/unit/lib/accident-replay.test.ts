import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { forgetLoadedFiles, loadAreaIndex } from '@/lib/accidents/areas'
import { accidentOf, countsWeekdaysOnly, decodeRecords } from '@/lib/accidents/places'
import {
  accidentFacts, dotScale, heatIntensity, hourCounts, hourlyCounts, inPeriod, loadReplaySpots, mostDotsInAnHour, nextHour, parseReplayArea, periodTotals, replayPoints, total, tourStops,
  PERIODS, type ReplayArea, type ReplaySpot,
} from '@/lib/accidents/replay'
import { accidentPlaceFile, encodeAccident, placeRow, singlesFile, type TestAccident } from '../../fixtures/accident-places'

const area: ReplayArea = { latitude: 36.38, longitude: 140.46, radius: 500 }
const spot = (id: string, accidents: readonly TestAccident[], north = 0): ReplaySpot => ({
  id, title: `${id}交差点`, latitude: area.latitude + north / 10000, longitude: area.longitude, place: null,
  records: Array.from(decodeRecords(accidents.map(encodeAccident).join('')), accidentOf),
})
const times = (count: number, accident: TestAccident) => Array.from({ length: count }, () => accident)

describe('時間ごとの数え方', () => {
  it('事故のない時間を飛ばし、夜中で最初にもどる', () => {
    const counts = Array(24).fill(0)
    expect(nextHour(counts, null)).toBeNull()
    counts[7] = 1
    counts[23] = 2
    expect(nextHour(counts, null)).toBe(7)
    expect(nextHour(counts, 7)).toBe(23)
    expect(nextHour(counts, 23)).toBe(7)
  })

  it('歩行者と自転車の両方が関わる事故は、どちらの条件にも入り、「すべて」では1件', () => {
    const spots = [spot('a', [...times(3, { hour: 7, pedestrian: true }), ...times(2, { hour: 7, pedestrian: true, bicycle: true }), { hour: 7 }])]
    expect(['pedestrian', 'bicycle', 'all'].map((who) => periodTotals(spots, who as 'all').all)).toEqual([5, 2, 6])
    expect(replayPoints(spots, 'bicycle', 'all').map(({ hours }) => hours[7])).toEqual([2])
    expect(replayPoints(spots, 'bicycle', 'evening')).toEqual([])
  })

  it('登校・下校は土日祝をのぞき、そのあいだは棒グラフの24本も平日だけにそろえる', () => {
    const spots = [spot('a', [{ hour: 7 }, { hour: 8, dayOff: true }, { hour: 10 }, { hour: 10, dayOff: true }, { hour: 15 }, { hour: 16, dayOff: true }, { hour: 17, dayOff: true }])]
    expect(periodTotals(spots, 'all')).toEqual({ all: 7, morning: 1, afternoon: 1, evening: 1 })
    expect(PERIODS.filter(({ id }) => countsWeekdaysOnly(id)).map(({ id }) => id)).toEqual(['morning', 'afternoon'])
    expect(hourlyCounts(spots, 'all', 'all')[10]).toBe(2)
    expect(hourlyCounts(spots, 'all', 'morning')[10]).toBe(1)
    // どの時間帯でも、棒のうちその時間の分を足すと、ボタンの件数・地図の点の合計と同じになる
    for (const { id } of PERIODS) {
      const bars = hourlyCounts(spots, 'all', id).filter((_, hour) => inPeriod(hour, id))
      expect([total(bars), total(hourCounts(replayPoints(spots, 'all', id)))]).toEqual([periodTotals(spots, 'all')[id], periodTotals(spots, 'all')[id]])
    }
  })

  it('巡る地点は多い順に5つまで。同じ件数なら、中心に近い方を先にする', () => {
    const spots = Array.from({ length: 7 }, (_, at) => spot(String(at), [{ hour: 14 }, { hour: 15 }, ...times(at === 6 ? 3 : 1, { hour: 16 })], at)).reverse()
    expect(tourStops(replayPoints(spots, 'all', 'afternoon'), area).map(({ id }) => id)).toEqual(['6', '0', '1', '2', '3'])
  })

  it('点が多いほど小さく、うすくする。少なければ元のまま。再生中の縮尺は、点のいちばん多い時間で決める', () => {
    expect([0, 1, 60].map((dots) => dotScale(dots, 110, 5))).toEqual([1, 1, 1])
    // 円の半径110px に650か所: 点の面積の合計が、円の2割になる
    const size = 5 * dotScale(650, 110, 5)
    expect(650 * size ** 2 / 110 ** 2).toBeCloseTo(0.2)
    expect(dotScale(650, 220, 5)).toBeGreaterThan(dotScale(650, 110, 5))
    expect(dotScale(1e6, 110, 5)).toBe(0.3)
    expect(heatIntensity(10, 110, 30)).toBe(1.25)
    expect(heatIntensity(9000, 110, 30)).toBeCloseTo(heatIntensity(900, 110, 30) / 10)
    const points = replayPoints([spot('a', [{ hour: 8 }, { hour: 9 }]), spot('b', times(5, { hour: 9 })), spot('c', [{ hour: 20 }])], 'all', 'all')
    expect(mostDotsInAnHour(points)).toBe(2)
    expect(mostDotsInAnHour([])).toBe(0)
  })

  it('1件だけの場所の事故を、いつ・だれの事故か分かる言葉にする', () => {
    const [weekday, holiday] = spot('a', [{ year: 2023, hour: 8, pedestrian: true, rain: true }, { year: 2020, hour: 21, bicycle: true, fatal: true, dayOff: true }]).records
    expect(accidentFacts(weekday)).toBe('2023年・平日の8時台・歩行者・雨')
    expect(accidentFacts(holiday)).toBe('2020年・土日祝の21時台・自転車・死亡事故')
  })
})

describe('さがす範囲', () => {
  it('日本の中の位置と、決まった半径だけを受け付ける', () => {
    const params = new URLSearchParams('latitude=36.38&longitude=140.46&radius=500')
    expect(parseReplayArea(params)).toEqual(area)
    for (const [key, value] of [['latitude', ''], ['longitude', '179'], ['radius', '5000'], ['latitude', 'NaN']]) {
      const invalid = new URLSearchParams(params)
      invalid.set(key, value)
      expect(parseReplayArea(invalid)).toBeNull()
    }
  })
})

describe('円の中の事故を集める', () => {
  const shared = placeRow(3638200, 14046000, 1, 0, 1, 1, [{ hour: 8 }, { hour: 9 }])
  const files: Record<string, unknown> = {
    '/data/accidents/areas.json': {
      prefectures: [['08', '茨城県', 'いばらきけん', 100]], cities: [],
      towns: [['08201', '水戸市', 'みとし', 50, [36300, 140380, 36420, 140560]], ['08221', 'ひたちなか市', 'ひたちなかし', 30, [36380, 140450, 36450, 140600]], ['08202', '日立市', 'ひたちし', 30, [36500, 140500, 36700, 140700]]],
    },
    '/data/accidents/towns/08201.json': accidentPlaceFile({ places: [
      shared,
      placeRow(3638000, 14046100, 1, 500, 0, 0, [{ hour: 7 }, { hour: 7, pedestrian: true }, { hour: 22 }]),
      placeRow(3638100, 14045900, 0, 0, 2, -1, [{ hour: 5, fatal: true }]), // 1件だけの死亡事故
      placeRow(3639000, 14046000, 0, 0, 2, -1, [{ hour: 5 }, { hour: 6 }]), // 北へ約1.1km
    ] }),
    '/data/accidents/towns/08221.json': accidentPlaceFile({ code: '08221', name: 'ひたちなか市', places: [shared] }),
    '/data/accidents/singles/08201.json': singlesFile('08201', [[3637900, 14046000, { hour: 15, bicycle: true, intersection: true }], [3630000, 14040000, { hour: 1 }]]),
    '/data/accidents/singles/08221.json': singlesFile('08221', [[3638300, 14046200, { hour: 18 }]]),
  }
  beforeEach(() => {
    forgetLoadedFiles()
    vi.stubGlobal('fetch', vi.fn(async (path: string) => (path in files ? { ok: true, json: async () => files[path] } : { ok: false, status: 404 })))
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('2件以上の場所も、1件だけの場所も、1件を1回だけ数えてすべて集める', async () => {
    const spots = await loadReplaySpots(await loadAreaIndex(), area)
    expect(periodTotals(spots, 'all').all).toBe(3 + 2 + 1 + 2)
    // 名前のある場所は町の一覧と同じ名前。1件だけの場所は、交差点か道路かだけ
    expect(spots.map(({ title, place, records }) => [title, place !== null, records.length])).toEqual([
      ['大工町交差点', true, 3], ['酒門町交差点', true, 2], ['見川町の道路', true, 1], ['交差点', false, 1], ['道路', false, 1],
    ])
    expect(new Set(spots.map(({ id }) => id)).size).toBe(spots.length)
  })

  it('円の外の場所は入れず、かからない町のファイルは読まない', async () => {
    const wide = await loadReplaySpots(await loadAreaIndex(), { ...area, radius: 3000 })
    expect(periodTotals(wide, 'all').all).toBe(10)
    expect(vi.mocked(fetch).mock.calls.map(([path]) => String(path)).filter((path) => path.includes('08202'))).toEqual([])
  })

  it('1つでも読めないファイルがあれば、少ない件数を出さずにエラーにする', async () => {
    vi.mocked(fetch).mockImplementation((async (path: string) => (path.includes('singles/08221') || !(path in files) ? { ok: false, status: 503 } : { ok: true, json: async () => files[path] })) as unknown as typeof fetch)
    await expect(loadReplaySpots(await loadAreaIndex(), area)).rejects.toThrow()
  })
})
