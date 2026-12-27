import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ReplayPage, { metadata } from '@/app/accidents/replay/page'
import AccidentReplay from '@/components/accidents/replay'
import { WalkPanel, type Motion } from '@/components/accidents/replay-walk'
import { forgetLoadedFiles } from '@/lib/accidents/areas'
import { ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { absoluteUrl } from '@/lib/seo'
import { shareHash, type Walk } from '@/lib/accidents/family'
import type { ReplayPoint } from '@/lib/accidents/replay'
import { accidentPlaceFile, placeRow, singlesFile, type TestAccident } from '../../fixtures/accident-places'

interface MapProps { points: ReplayPoint[]; onSelect: (point: ReplayPoint) => void; onReady: (ready: boolean) => void }
const map: { props: MapProps | null } = { props: null }
const box: { pick: ((center: [number, number], label: string) => void) | null } = { pick: null }
vi.mock('@/components/map/map-search', () => ({ default: ({ onPickPlace }: { onPickPlace: NonNullable<typeof box.pick> }) => { box.pick = onPickPlace; return null } }))
vi.mock('@/components/accidents/replay-map', async () => {
  const { useEffect } = await import('react')
  return { default: function TestMap(props: MapProps) {
    const { onReady } = props
    map.props = props
    useEffect(() => { onReady(true) }, [onReady])
    return <div>地図の準備完了</div>
  } }
})

// はじめに開く柏駅(北緯35.8623・東経139.9715)のまわり
const station: readonly TestAccident[] = [
  { hour: 8, pedestrian: true }, { hour: 8, pedestrian: true }, { hour: 8 }, { hour: 16 }, { hour: 16 },
]
const place = (north: number, accidents: readonly TestAccident[], junction = 0) => placeRow(3586200 - north, 13997100, 1, 0, 0, junction, accidents)
const kashiwa = (places: unknown[]) => accidentPlaceFile({ code: '12217', name: '柏市', areas: [['12217', '柏市']], towns: ['柏1丁目'], junctions: ['柏駅入口', '柏三丁目'], places })
const files: Record<string, unknown> = {}
let broken = ''

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const start = async (total: number) => {
  render(<AccidentReplay />)
  await screen.findByText(`計 ${total} 件`)
  await screen.findByText('地図の準備完了')
}
/** 1か所だけ・5件 */
const onePlace = () => {
  files['/data/accidents/towns/12217.json'] = kashiwa([place(0, station)])
  files['/data/accidents/singles/12217.json'] = singlesFile('12217', [])
}
/** 3か所・8件。3つめは、1件だけの場所 */
const threePlaces = () => {
  files['/data/accidents/towns/12217.json'] = kashiwa([place(0, station), place(200, [{ hour: 8, pedestrian: true }, { hour: 8, pedestrian: true }], 1)])
  files['/data/accidents/singles/12217.json'] = singlesFile('12217', [[3586100, 13997100, { year: 2023, hour: 8, pedestrian: true, intersection: true }]])
}

beforeEach(() => {
  forgetLoadedFiles()
  broken = ''
  files['/data/accidents/areas.json'] = { prefectures: [['12', '千葉県', 'ちばけん', 100]], cities: [], towns: [['12217', '柏市', 'かしわし', 50, [35800, 139900, 35930, 140060]]] }
  onePlace()
  vi.stubGlobal('fetch', vi.fn(async (path: string) => (path in files && !(broken && path.includes(broken)) ? { ok: true, status: 200, json: async () => files[path] } : { ok: false, status: 503 })))
  // jsdom には、ダイアログを開く機能がない
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null, '', '/') })

describe('事故の再生', () => {
  it('初回HTMLの正規URL・出典・パンくずは、共有した場所や検索条件を含まない', () => {
    const hash = shareHash({ latitude: 35.861, longitude: 139.971, radius: 1000 }, 'morning', 'pedestrian')
    window.history.replaceState(null, '', '/accidents/replay' + hash)
    const html = renderToStaticMarkup(<ReplayPage />)
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const path = '/accidents/replay'
    expect(metadata.alternates?.canonical).toBe(path)
    const schema = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!)
    expect(schema.url).toBe(absoluteUrl(path))
    expect(schema.description).toBe(metadata.description)
    expect(schema.citation).toBe(ACCIDENT_SOURCE)
    expect(doc.querySelector('a[href="' + schema.citation + '"]')).toBeTruthy()
    expect(schema.breadcrumb.itemListElement.map((item: { item: string }) => item.item))
      .toEqual(['/lp', '/accidents', path].map(absoluteUrl))
    expect(JSON.stringify(schema)).not.toMatch(/latitude|longitude|35\.861|139\.971|time=morning|participant=pedestrian/)
  })

  it('30秒ガイドは6つの場面を見せ、終わると全時間帯にもどる', async () => {
    threePlaces()
    await start(8)
    vi.useFakeTimers()
    fireEvent.click(button('30秒で見る'))
    for (let n = 1; n <= 6; n++) {
      expect(screen.getByText(new RegExp('30秒ガイド.*' + n + ' / 6'))).toBeInTheDocument()
      if (n === 5) expect(screen.getByText(/柏駅入口交差点 ・ 中心/)).toBeInTheDocument()
      act(() => { vi.advanceTimersByTime(5000) })
    }
    expect(screen.queryByText(/30秒ガイド/)).toBeNull()
    expect(button('全時間帯')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('計 8 件')).toBeInTheDocument()
  })

  it('30秒ガイドの「登校」の場面で地図の点を押すと、その場所のすべての時間の件数を出す', async () => {
    await start(5)
    fireEvent.click(button('30秒で見る'))
    fireEvent.click(button('次の場面'))
    expect(screen.getByText(/^登校\s3件$/)).toBeInTheDocument()
    expect(map.props!.points.map(({ hours }) => hours[16])).toEqual([0])
    act(() => { map.props!.onSelect(map.props!.points[0]) })
    expect(screen.getByRole('region', { name: '選択した地点' })).toHaveTextContent('全時間帯 5件')
  })

  it('さがした場所を読み込むあいだに「歩行者」を選んだら、そのまま歩行者の件数を出し、全員のガイドを始めない', async () => {
    await start(5)
    act(() => { box.pick!([139.9715, 35.8623], '柏駅') })
    fireEvent.click(button('歩行者'))
    expect(await screen.findByText('計 2 件')).toBeInTheDocument()
    expect(screen.queryByText(/30秒ガイド/)).toBeNull()
    expect(button('歩行者')).toHaveAttribute('aria-pressed', 'true')
    // 何も選ばなければ、さがしたあとにガイドが始まる
    act(() => { box.pick!([139.9715, 35.8623], '柏駅') })
    expect(await screen.findByText(/30秒ガイド/)).toBeInTheDocument()
    expect(screen.getByText(/^全体\s5件$/)).toBeInTheDocument()
  })

  it('共有リンクの場所と条件で開き、別の範囲を調べたら、前の場所を URL に残さない', async () => {
    window.history.replaceState(null, '', '/accidents/replay#latitude=35.862&longitude=139.971&radius=1000&time=morning&participant=pedestrian')
    render(<AccidentReplay />)
    expect(await screen.findByText('共有された場所付近')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '登校、平日7〜9時、2件' })).toHaveAttribute('aria-pressed', 'true')
    expect(window.location.hash).toContain('latitude=35.862')
    fireEvent.click(button('3 km'))
    expect(window.location.hash).toBe('')
    expect(window.location.pathname).toBe('/accidents/replay')
  })

  it('同じタブに別の共有リンクを貼ったら、その場所と条件に変える', async () => {
    files['/data/accidents/towns/12217.json'] = kashiwa([place(0, station), place(700, [{ hour: 7 }, { hour: 8 }], 1)])
    window.history.replaceState(null, '', '/accidents/replay#latitude=35.862&longitude=139.971&radius=1000&time=all&participant=all')
    render(<AccidentReplay />)
    expect(await screen.findByText('計 7 件')).toBeInTheDocument()
    act(() => {
      window.history.replaceState(null, '', '/accidents/replay#latitude=35.862&longitude=139.971&radius=500&time=morning&participant=pedestrian')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByText('計 2 件')).toBeInTheDocument()
    expect(button('500 m')).toHaveAttribute('aria-pressed', 'true')
    expect(button('歩行者')).toHaveAttribute('aria-pressed', 'true')
    expect(button('登校、平日7〜9時、2件')).toHaveAttribute('aria-pressed', 'true')
  })

  it('同じタブに貼った共有リンクの履歴を Next.js に覚えさせる(別のページから「戻る」で帰れるように)', async () => {
    await start(5)
    window.history.replaceState(null, '', '/accidents/replay#latitude=35.862&longitude=139.971&radius=500&time=all&participant=all')
    const remember = vi.spyOn(window.history, 'replaceState')
    act(() => { window.dispatchEvent(new HashChangeEvent('hashchange')) })
    expect(remember).toHaveBeenCalledExactlyOnceWith(null, '', window.location.href)
    expect(await screen.findByText('共有された場所付近')).toBeInTheDocument()
  })

  it('検索の答えを待つあいだに半径を変えたら、あとから届いた場所も、変えたあとの半径で調べる', async () => {
    await start(5)
    const answer = box.pick!
    fireEvent.click(button('3 km'))
    act(() => { answer([139.9715, 35.8623], '柏駅') })
    expect(button('3 km')).toHaveAttribute('aria-pressed', 'true')
    expect(await screen.findByText('計 5 件')).toBeInTheDocument()
  })

  it('前の場所のデータが、次の場所を選んだのと同じ瞬間に届いても、次の場所の件数として出さない', async () => {
    let arrive = () => {}
    const waiting = new Promise<void>((resolve) => { arrive = resolve })
    const never = new Promise<void>(() => {})
    vi.mocked(fetch).mockImplementation((async (path: string) => { if (path.includes('/towns/12217')) await waiting; if (path.includes('/27')) await never; return { ok: true, status: 200, json: async () => files[path] } }) as unknown as typeof fetch)
    files['/data/accidents/areas.json'] = { prefectures: [['12', '千葉県', 'ちばけん', 100]], cities: [], towns: [['12217', '柏市', 'かしわし', 50, [35800, 139900, 35930, 140060]], ['27127', '北区', 'きたく', 50, [34690, 135480, 34730, 135520]]] }
    render(<AccidentReplay />)
    await screen.findByText('地図の準備完了')
    await act(async () => {
      box.pick!([135.4959, 34.7025], '大阪駅')
      arrive()
      for (let turn = 0; turn < 20; turn++) await Promise.resolve()
    })
    expect(screen.getByText('大阪駅')).toBeInTheDocument()
    expect(screen.queryByText(/^計/)).toBeNull()
    expect(screen.getByText('周辺の事故を集計中…')).toBeInTheDocument()
  })

  it('朝からの再生は、事故のない時間も飛ばさない。こどもモードでは言葉がやさしくなる', async () => {
    await start(5)
    vi.useFakeTimers()
    fireEvent.click(button('朝6時から24時間を再生'))
    expect(button('6時台、0件')).toHaveAttribute('aria-pressed', 'true')
    act(() => { vi.advanceTimersByTime(1100) })
    expect(button('7時台、0件')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button('こどもモード'))
    expect(button('わたりかたを みる')).toBeInTheDocument()
    expect(button(/いき、平日7〜9時/)).toBeInTheDocument()
  })

  it('いちばん多い時間から始まり、手で選んだあとは、その時間・選んだ速さから続ける', async () => {
    await start(5)
    fireEvent.click(await screen.findByRole('button', { name: '一時停止' }))
    expect(button('8時台、3件')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button('9時台、0件'))
    expect(button('9時台、0件')).toHaveAttribute('aria-pressed', 'true')
    vi.useFakeTimers()
    fireEvent.click(button(/再生速度/))
    fireEvent.click(button('再生'))
    act(() => { vi.advanceTimersByTime(800) })
    expect(button('16時台、2件')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button('全時間帯'))
    expect(button('全時間帯')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('5 件')).toBeInTheDocument()
  })

  it('歩行者・自転車と時間帯で絞り、0件になってももどれる。絞るたびにデータを読み直さない', async () => {
    await start(5)
    const loaded = vi.mocked(fetch).mock.calls.length
    fireEvent.click(button('歩行者'))
    expect(button('登校、平日7〜9時、2件')).toBeInTheDocument()
    fireEvent.click(button('下校、平日14〜17時、0件'))
    expect(button('地点を巡る')).toBeDisabled()
    fireEvent.click(button('全時間帯に戻す'))
    expect(button('全時間帯')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button('自転車'))
    fireEvent.click(button('すべてに戻す'))
    expect(button('下校、平日14〜17時、2件')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledTimes(loaded)
  })

  it('登校を選ぶと、ボタンも棒グラフも土日祝をのぞいた件数になる', async () => {
    files['/data/accidents/towns/12217.json'] = kashiwa([place(0, [...station, { hour: 8, dayOff: true }, { hour: 10, dayOff: true }])])
    await start(7)
    fireEvent.click(await screen.findByRole('button', { name: '一時停止' }))
    expect(button('8時台、4件')).toBeInTheDocument()
    fireEvent.click(button('登校、平日7〜9時、3件'))
    expect(button('平日の8時台、3件')).toBeInTheDocument()
    expect(button('平日の10時台、0件')).toBeInTheDocument()
    // 登校の外の時間を選んだら、すべての日にもどす
    fireEvent.click(button('平日の10時台、0件'))
    expect(button('10時台、1件')).toHaveAttribute('aria-pressed', 'true')
  })

  it('条件に合う地点を順に巡り、手で動かすと止まり、最後の地点で終わる', async () => {
    threePlaces()
    await start(8)
    fireEvent.click(button('歩行者'))
    fireEvent.click(button('登校、平日7〜9時、5件'))
    vi.useFakeTimers()
    fireEvent.click(button('地点を巡る'))
    const stop = () => screen.getByRole('region', { name: '地点ガイド' })
    expect(stop()).toHaveTextContent('柏駅入口交差点')
    expect(stop()).toHaveTextContent('登校 平日7〜9時 2件')
    act(() => { vi.advanceTimersByTime(5000) })
    expect(stop()).toHaveTextContent('柏三丁目交差点')
    fireEvent.click(button('前の地点'))
    act(() => { vi.advanceTimersByTime(6000) })
    expect(stop()).toHaveTextContent('柏駅入口交差点')
    fireEvent.click(button('次の地点'))
    fireEvent.click(button('地点ガイドを再生'))
    act(() => { vi.advanceTimersByTime(5000) })
    // 1件だけの場所は、名前とくわしい件数のかわりに、どんな事故だったかを書く
    expect(stop()).toHaveTextContent('2023年・平日の8時台・歩行者')
    expect(within(stop()).queryByRole('button', { name: 'くわしく見る' })).toBeNull()
    expect(button('最初の地点から再生')).toBeInTheDocument()
    fireEvent.click(button('地点ガイドを閉じる'))
    expect(button('登校、平日7〜9時、5件')).toHaveAttribute('aria-pressed', 'true')
    expect(button('地点を巡る')).toHaveFocus()
  })

  it('地点のくわしい件数を、いまの条件のまま、その場で開く。位置は URL に書かず、サーバーにも送らない', async () => {
    const before = window.location.href
    await start(5)
    fireEvent.click(button('歩行者'))
    fireEvent.click(button('地点を巡る'))
    fireEvent.click(button('くわしく見る'))
    const detail = within(screen.getByRole('dialog', { name: '地点の詳細' }))
    expect(detail.getByRole('heading', { name: '柏駅入口交差点' })).toBeInTheDocument()
    expect(detail.getByText(/いまの条件\(歩行者\)に合う/)).toHaveTextContent('に合う2件の内訳です。この場所の事故は、ぜんぶで5件あります。')
    expect(detail.getByText('土日祝もふくむ')).toBeInTheDocument()
    // 再生の地図には、この場所の円を出していない
    expect(detail.getByText(/^この場所の中心から半径30m以内で起きた事故です/)).toBeInTheDocument()
    expect(window.location.href).toBe(before)
    expect(vi.mocked(fetch).mock.calls.map(([path]) => path).sort()).toEqual(['/data/accidents/areas.json', '/data/accidents/singles/12217.json', '/data/accidents/towns/12217.json'])
  })

  it('動きを減らす設定では、自分からは再生しない', async () => {
    threePlaces()
    const media = window.matchMedia('all')
    vi.spyOn(window, 'matchMedia').mockReturnValue({ ...media, matches: true })
    await start(8)
    expect(button('再生')).toBeInTheDocument()
    fireEvent.click(button('地点を巡る'))
    expect(button('地点ガイドを再生')).toBeInTheDocument()
  })

  it('1件だけの場所のファイルだけが読めなくても、少ない件数は出さず、もう一度読める', async () => {
    threePlaces()
    broken = '/singles/'
    render(<AccidentReplay />)
    const retry = await screen.findByRole('button', { name: '再試行' })
    expect(screen.getByText(/読み込めませんでした/)).toBeInTheDocument()
    expect(screen.queryByText(/^計/)).toBeNull()
    broken = ''
    fireEvent.click(retry)
    expect(await screen.findByText('計 8 件')).toBeInTheDocument()
  })

  it('共有リンクで開いて読み込めなかったとき、もう一度試しても、リンクの場所を URL から消さない', async () => {
    window.history.replaceState(null, '', '/accidents/replay#latitude=35.862&longitude=139.971&radius=1000&time=morning&participant=pedestrian')
    broken = '/singles/'
    render(<AccidentReplay />)
    const retry = await screen.findByRole('button', { name: '再試行' })
    broken = ''
    fireEvent.click(retry)
    expect(await screen.findByText('計 2 件')).toBeInTheDocument()
    expect(screen.getByText('共有された場所付近')).toBeInTheDocument()
    expect(window.location.hash).toContain('latitude=35.862')
  })

  it('小窓は、画面から消える前に閉じる(ブラウザが、開いたときのボタンへフォーカスをもどせるように)', async () => {
    const onScreen: boolean[] = []
    HTMLDialogElement.prototype.close = function () { onScreen.push(this.isConnected); this.open = false }
    await start(5)
    fireEvent.click(button('家族に共有・印刷'))
    fireEvent.click(within(screen.getByRole('dialog', { name: '共有と印刷' })).getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('dialog', { name: '共有と印刷' })).toBeNull()
    expect(onScreen).toEqual([true])
  })

  it('徒歩ルートを歩くあいだ、変わり続ける距離は読み上げず、止まった地点と到着だけを知らせる', () => {
    const point = { hours: Array.from({ length: 24 }, (_, hour) => (hour === 8 ? 3 : 0)) } as ReplayPoint
    const walk: Walk = { coords: [[139.97, 35.86], [139.98, 35.86]], lengths: [0, 900], meters: 900, partial: false, count: 3, stops: [{ at: 400, point }] }
    const panel = (motion: Motion) => <WalkPanel walks={[walk]} route={0} motion={motion} via={false} change={vi.fn()} choose={vi.fn()} edit={vi.fn()} exit={vi.fn()} lesson={vi.fn()} />
    const { rerender } = render(panel({ meters: 120, next: 0, running: true, waiting: false }))
    expect(screen.getByText('出発地から 120m')).toBeInTheDocument()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    rerender(panel({ meters: 400, next: 1, running: true, waiting: true }))
    expect(screen.getByRole('status')).toHaveTextContent('ここで確認 ・ 3件の記録')
    rerender(panel({ meters: 900, next: 1, running: false, waiting: false }))
    expect(screen.getByRole('status')).toHaveTextContent('目的地に到着')
  })

  it('半径を変えると数え直す。記録がない範囲を「安全」とは書かない', async () => {
    files['/data/accidents/towns/12217.json'] = kashiwa([place(700, station)])
    await start(5)
    fireEvent.click(button('500 m'))
    expect(await screen.findByText(/2019〜2025年の事故の記録がありません。安全だという意味ではない/)).toBeInTheDocument()
    expect(button('30秒で見る')).toBeDisabled()
    fireEvent.click(button('3 kmに広げる'))
    expect(await screen.findByText('計 5 件')).toBeInTheDocument()
  })
})
