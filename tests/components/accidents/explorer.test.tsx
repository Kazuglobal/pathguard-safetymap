import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AccidentExplorer from '@/components/accidents/explorer'
import { AboutData } from '@/components/accidents/about-data'
import { forgetLoadedFiles } from '@/lib/accidents/areas'
import type { RankedPlace } from '@/lib/accidents/places'
import { searchSchools } from '@/lib/school-search'
import { accidentPlaceFile, placeRow } from '../../fixtures/accident-places'

// Next.js は history.pushState / replaceState を拾って useSearchParams を更新する
vi.mock('next/navigation', () => ({
  useSearchParams: () => {
    const search = useSyncExternalStore(
      (notify) => { window.addEventListener('test:navigate', notify); return () => window.removeEventListener('test:navigate', notify) },
      () => window.location.search,
    )
    return new URLSearchParams(search)
  },
}))

interface MapProps { ranked: readonly RankedPlace[]; chosen: RankedPlace | null; around: { label: string } | null; onChoose: (id: string) => void }
const map: { props: MapProps | null } = { props: null }
vi.mock('next/dynamic', () => ({ default: () => (props: MapProps) => { map.props = props; return <div data-testid="map" /> } }))
vi.mock('@/lib/school-search', async (original) => ({ ...(await original<typeof import('@/lib/school-search')>()), searchSchools: vi.fn() }))

const areas = {
  prefectures: [['08', '茨城県', 'いばらきけん', 100], ['01', '北海道', 'ほっかいどう', 100]],
  cities: [],
  towns: [['08201', '水戸市', 'みとし', 50, [36300, 140380, 36420, 140560]], ['01470', '音威子府村', 'おといねっぷむら', 1, [44700, 142200, 44800, 142300]]],
}
const quiet = accidentPlaceFile({ code: '01470', name: '音威子府村', few: 1, areas: [['01470', '音威子府村']], junctions: [], towns: ['字音威子府'], places: [placeRow(4472000, 14226000, 0, 400, 0, -1, [{}])] })
const many = accidentPlaceFile({ places: Array.from({ length: 14 }, (_, at) => placeRow(3630000 + at * 100, 14040000, 1, 0, 2, -1, Array.from({ length: 20 - at }, () => ({})))) })
const files: Record<string, unknown> = {
  '/data/accidents/areas.json': areas,
  '/data/accidents/towns/08201.json': accidentPlaceFile(),
  '/data/accidents/towns/01470.json': quiet,
  '/data/accidents/regions/08.json': accidentPlaceFile({ code: '08', name: '茨城県', spots: 900 }),
  '/data/accidents/regions/jp.json': accidentPlaceFile({ code: 'jp', name: '全国', spots: 9000 }),
}
let broken = false

const go = (path: string) => window.history.replaceState(null, '', path)
const cards = () => screen.getAllByRole('button', { name: /番目/ })
const open = async (path: string) => {
  go(path)
  render(<AccidentExplorer />)
  await waitFor(() => expect(cards().length).toBeGreaterThan(0))
}

beforeEach(() => {
  forgetLoadedFiles()
  files['/data/accidents/towns/08201.json'] = accidentPlaceFile()
  files['/data/accidents/towns/01470.json'] = quiet
  broken = false
  map.props = null
  window.localStorage.clear()
  window.scrollTo = vi.fn()
  for (const name of ['pushState', 'replaceState'] as const) {
    const original = History.prototype[name]
    vi.spyOn(window.history, name).mockImplementation((...args) => { original.apply(window.history, args); window.dispatchEvent(new Event('test:navigate')) })
  }
  vi.stubGlobal('fetch', vi.fn(async (path: string) => (broken && path.includes('/towns/') ? { ok: false, status: 503 } : path in files ? { ok: true, status: 200, json: async () => files[path] } : { ok: false, status: 404 })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); go('/') })

describe('町の交通事故が多い場所', () => {
  it('読み方の解説で、架空の事故率と実際の通行目的別統計を明確に分ける', () => {
    render(<AboutData />)
    expect(screen.getByRole('heading', { name: '事故件数と事故率の違い' })).toBeInTheDocument()
    expect(screen.getByText(/1万台あたりでは1件と5件になります（架空の例）/)).toHaveTextContent('事故率は未算出')
    expect(screen.getByRole('heading', { name: '登下校時間帯と実際の通学中の事故の違い' })).toBeInTheDocument()
    expect(screen.getByText(/学校の休校日や長期休暇、通行目的は判定していません/)).toBeInTheDocument()
    expect(screen.getByText(/全国.*単位・対象・期間が異なります/)).toBeInTheDocument()
    expect(screen.getByText('232人')).toBeInTheDocument()
    expect(screen.getByText('484人')).toBeInTheDocument()
    expect(screen.getByText(/地図の件数と合算しない/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /内閣府 令和7年交通安全白書/ })).toHaveAttribute('href', expect.stringContaining('cao.go.jp'))
  })

  it('はじめて開くと町を選ぶところが開いていて、ひらがなで町をさがせる', async () => {
    await open('/accidents')
    expect(screen.getByRole('heading', { name: '全国で事故が多い場所' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('町の名前・学校の名前でさがす'), { target: { value: 'みと' } })
    fireEvent.click(await screen.findByRole('button', { name: /水戸市\s*茨城県/ }))
    expect(await screen.findByRole('heading', { name: '水戸市で事故が多い場所' })).toBeInTheDocument()
    expect(window.location.search).toBe('?prefecture=08&municipality=08201')
    expect(screen.queryByLabelText('町の名前・学校の名前でさがす')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /見ている場所/ })).toHaveFocus()
    expect(cards()[0]).toHaveTextContent('大工町交差点')
    expect(cards()[0]).toHaveTextContent('4件')
  })

  it('はじめては紹介ページの「うちの町」を開く。ここで選んだ町は別に覚え、「うちの町」を書きかえない', async () => {
    const lpTown = JSON.stringify({ prefecture: '08', town: '08201' })
    window.localStorage.setItem('pathguardian:lp-town:v1', lpTown)
    await open('/accidents')
    expect(await screen.findByRole('heading', { name: '水戸市で事故が多い場所' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /見ている場所/ }))
    fireEvent.change(screen.getByLabelText('都道府県'), { target: { value: '' } })
    expect(await screen.findByRole('heading', { name: '全国で事故が多い場所' })).toBeInTheDocument()
    expect(window.location.pathname + window.location.search).toBe('/accidents')
    expect(window.localStorage.getItem('pathguardian:lp-town:v1')).toBe(lpTown)
    expect(JSON.parse(window.localStorage.getItem('pathguardian:accidents-area:v1')!)).toEqual({ prefecture: '', town: '' })
  })

  it('歩行者・登校の時間で絞ると、件数と順番と見出しが変わる', async () => {
    await open('/accidents?prefecture=08&municipality=08201')
    fireEvent.click(screen.getByRole('button', { name: '歩行者' }))
    expect(screen.getByRole('heading', { name: '水戸市で歩行者の事故が多い場所' })).toBeInTheDocument()
    expect(cards().map((card) => card.textContent)).toEqual([expect.stringContaining('酒門町交差点'), expect.stringContaining('大工町交差点')])
    fireEvent.click(screen.getByRole('button', { name: '登校時間帯(平日の朝7〜8時台)' }))
    expect(cards()).toHaveLength(1)
    expect(screen.getByRole('heading', { name: '水戸市で歩行者の事故が起きた場所' })).toBeInTheDocument()
    expect(screen.getByText(/水戸市の7年ぶんの事故/)).toBeInTheDocument()
    expect(window.location.search).toContain('participant=pedestrian&time=morning')
    expect(map.props?.ranked.map(({ count }) => count)).toEqual([1])
  })

  it('事故率と通学中の件数が未算出・特定不可であると、絞り込み前後でも示す', async () => {
    await open('/accidents?prefecture=08&municipality=08201')
    const note = screen.getByRole('complementary', { name: '事故データの読み方' })
    expect(note).toHaveTextContent('交通量あたりの事故率未算出')
    expect(note).toHaveTextContent('実際の通学中の事故このデータでは特定できません')
    expect(note).toHaveTextContent('件数が少なくても安全とは限りません')
    expect(screen.getByText(/地域全体・絞り込み前/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '下校時間帯(平日の午後2〜4時台)' }))
    expect(screen.getByText(/通学以外の事故も含みます/)).toBeInTheDocument()
    expect(window.location.search).toContain('time=afternoon')
    expect(note).toHaveTextContent('交通量あたりの事故率未算出')
    expect(map.props?.ranked.map(({ count }) => count)).toEqual([1])
  })

  it('条件に合う事故がなければ、条件をもどせる', async () => {
    await open('/accidents?prefecture=08&municipality=08201')
    fireEvent.click(screen.getByRole('button', { name: '自転車' }))
    fireEvent.click(screen.getByRole('button', { name: '夜(夜7時〜朝4時台)' }))
    fireEvent.click(screen.getByRole('button', { name: '条件をもどす' }))
    expect(cards()).toHaveLength(3)
    expect(window.location.search).toBe('?prefecture=08&municipality=08201')
  })

  it('続けて押しても、先に選んだ条件が消えない', async () => {
    await open('/accidents?prefecture=08&municipality=08201')
    act(() => { screen.getByRole('button', { name: '歩行者' }).click(); screen.getByRole('button', { name: '夕方(夕方5〜6時台)' }).click() })
    expect(window.location.search).toContain('participant=pedestrian&time=evening')
  })

  it('絞っているときは、カードの件数が条件に合う分だけだと書き、登下校の件数は出さない', async () => {
    await open('/accidents?prefecture=08&municipality=08201&participant=pedestrian&time=morning')
    fireEvent.click(cards()[0])
    expect(screen.getByText(/いまの条件\(歩行者・平日の朝7〜8時台\)に合う/)).toHaveTextContent('に合う1件の内訳です。この場所の事故は、ぜんぶで3件あります。')
    expect(screen.queryByText('登下校時間帯(平日)')).not.toBeInTheDocument()
    expect(screen.getByText('選択条件に一致する事故')).toBeInTheDocument()
    expect(screen.queryByText('土日祝もふくむ')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '1日(すべての時間)' }))
    fireEvent.click(screen.getByRole('button', { name: 'すべて' }))
    expect(screen.queryByText(/いまの条件/)).not.toBeInTheDocument()
    expect(screen.getByText('登下校時間帯(平日)')).toBeInTheDocument()
    expect(screen.getByText('土日祝もふくむ')).toBeInTheDocument()
    expect(screen.getByText(/通学目的を示すものではありません/)).toBeInTheDocument()
  })

  it('条件を選んでいないのに場所がないときは、「条件をもどす」と言わない', async () => {
    // 2件以上の場所はなく、1件だけの死亡事故の場所がある町
    files['/data/accidents/towns/08201.json'] = accidentPlaceFile({ places: [placeRow(3634082, 14048151, 1, 60, 1, 1, [{ fatal: true }])] })
    go('/accidents?prefecture=08&municipality=08201')
    render(<AccidentExplorer />)
    expect(await screen.findByText(/7年に2件以上の事故が起きたところはありません/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '条件をもどす' })).not.toBeInTheDocument()
    // 隠している死亡事故があることは伝えて、すぐ見られるようにする
    expect(screen.getByText('1件だけの死亡事故の場所が1か所あります。')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '死亡事故だけを見る' }))
    expect(screen.getByRole('heading', { name: '水戸市で死亡事故が起きた場所' })).toBeInTheDocument()
    expect(cards()).toHaveLength(1)
  })

  it('カードを開くと時間・年ごとの件数が出て、地図でもその場所を選ぶ。もう一度押すと閉じる', async () => {
    await open('/accidents?prefecture=08&municipality=08201')
    fireEvent.click(cards()[0])
    expect(cards()[0]).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('table', { name: '時間ごとの事故の件数' })).toBeInTheDocument()
    expect(screen.getByText('歩くときのヒント')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /まわりの写真を見る/ })).toHaveAttribute('href', expect.stringContaining('viewpoint=36.38076,140.45809'))
    expect(map.props?.chosen?.place.id).toBe('3638076-14045809')
    expect(window.location.search).toContain('place=3638076-14045809')
    fireEvent.click(cards()[0])
    expect(map.props?.chosen).toBeNull()
    expect(window.location.search).not.toContain('place=')
  })

  it('共有されたリンクで開くと、その場所のカードまで動く', async () => {
    await open('/accidents?prefecture=08&municipality=08201&place=3634082-14048151')
    expect(cards()[1]).toHaveAttribute('aria-expanded', 'true')
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledTimes(1))
  })

  it('一覧にまだ出していない場所を地図で選ぶと、一覧の上に出す', async () => {
    files['/data/accidents/towns/08201.json'] = many
    await open('/accidents?prefecture=08&municipality=08201')
    expect(cards()).toHaveLength(10)
    act(() => map.props?.onChoose('3631300-14040000'))
    const apart = screen.getByText('地図で選んだ場所').parentElement!
    expect(within(apart).getByRole('button', { name: /14番目/ })).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(screen.getByRole('button', { name: /もっと見る/ }))
    expect(screen.queryByText('地図で選んだ場所')).not.toBeInTheDocument()
    expect(cards()).toHaveLength(14)
    // 広げた一覧の下の方を開いても、一覧は最初の10か所に戻らない
    fireEvent.click(cards()[12])
    expect(cards()).toHaveLength(14)
    expect(cards()[12]).toHaveAttribute('aria-expanded', 'true')
  })

  it('読み込めないときは0件と書かず、もう一度読み込める', async () => {
    broken = true
    go('/accidents?prefecture=08&municipality=08201')
    render(<AccidentExplorer />)
    expect(await screen.findByRole('alert')).toHaveTextContent('読み込めませんでした')
    expect(screen.queryByText(/ありません/)).not.toBeInTheDocument()
    broken = false
    fireEvent.click(screen.getByRole('button', { name: 'もう一度読み込む' }))
    await waitFor(() => expect(cards()).toHaveLength(3))
  })

  it('一覧にない町の番号なら、その都道府県を開く', async () => {
    await open('/accidents?prefecture=08&municipality=08999')
    expect(await screen.findByRole('heading', { name: '茨城県で事故が多い場所' })).toBeInTheDocument()
    expect(window.location.search).toBe('?prefecture=08')
    expect(screen.getByText(/市区町村を選ぶと/)).toBeInTheDocument()
  })

  it('1件だけの場所を出しているかは、いま並んでいる件数ではなく、もとの一覧で決めて書く', async () => {
    files['/data/accidents/towns/01470.json'] = accidentPlaceFile({ code: '01470', name: '音威子府村', few: 1 })
    await open('/accidents?prefecture=01&municipality=01470&participant=bicycle')
    expect(screen.getByText('事故が少ない町なので、1件だけの場所も出しています。')).toBeInTheDocument()
    expect(screen.queryByText(/1件しか事故がない場所は出していません/)).not.toBeInTheDocument()
    cleanup()
    await open('/accidents?prefecture=08&municipality=08201&participant=pedestrian&time=morning')
    expect(screen.getByText(/7年で2件以上起きた場所のうち、条件に合うのは1か所/)).toBeInTheDocument()
    expect(screen.getByText(/7年で1件しか事故がない場所は出していません/)).toBeInTheDocument()
  })

  it('事故が少ない町では、1件だけの場所も出していると書く', async () => {
    await open('/accidents?prefecture=01&municipality=01470')
    expect(screen.getByText('事故が少ない町なので、1件だけの場所も出しています。')).toBeInTheDocument()
    expect(cards()[0]).toHaveTextContent('字音威子府の道路')
  })

  it('現在地のまわりを出す。位置は URL にも保存にも残さない', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), { geolocation: { getCurrentPosition: (done: PositionCallback) => done({ coords: { latitude: 36.381, longitude: 140.458 } } as GeolocationPosition) } }))
    await open('/accidents')
    fireEvent.click(screen.getByRole('button', { name: '現在地' }))
    expect(await screen.findByRole('heading', { name: '現在地のまわりで事故が多い場所' })).toBeInTheDocument()
    expect(cards()).toHaveLength(1)
    expect(cards()[0]).toHaveTextContent('ここから約30m')
    expect(map.props?.around?.label).toBe('現在地')
    // まわりで開いた場所も、家の近くだと分かるので URL に書かない
    fireEvent.click(cards()[0])
    expect(cards()[0]).toHaveAttribute('aria-expanded', 'true')
    expect(map.props?.chosen?.place.id).toBe('3638076-14045809')
    expect(window.location.search).toBe('')
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('36.381')
    fireEvent.click(screen.getByRole('button', { name: '水戸市ぜんたいを見る' }))
    expect(await screen.findByRole('heading', { name: '水戸市で事故が多い場所' })).toBeInTheDocument()
  })

  it('学校は、ボタンを押したときだけ外の検索でさがし、そのまわりを出す', async () => {
    const school = { id: 'a', name: '五軒小学校', address: '茨城県水戸市', latitude: 36.381, longitude: 140.458 }
    vi.mocked(searchSchools).mockResolvedValue([school, { ...school, id: 'b' }])
    await open('/accidents')
    fireEvent.change(screen.getByLabelText('町の名前・学校の名前でさがす'), { target: { value: '五軒小学校' } })
    expect(searchSchools).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /という学校をさがす/ }))
    const found = await screen.findByRole('list', { name: '見つかった学校' })
    expect(within(found).getAllByRole('button')).toHaveLength(1)
    fireEvent.click(within(found).getByRole('button'))
    expect(await screen.findByRole('heading', { name: '五軒小学校のまわりで事故が多い場所' })).toBeInTheDocument()
    expect(window.location.search).toBe('')
    // 「戻る」を押したら、まわりをやめて、その前に見ていた範囲を出す
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')) })
    expect(await screen.findByRole('heading', { name: '全国で事故が多い場所' })).toBeInTheDocument()
  })

  it('現在地を待つ間に町を選んだら、あとから届いた現在地で上書きしない', async () => {
    let arrive: PositionCallback = () => undefined
    vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), { geolocation: { getCurrentPosition: (done: PositionCallback) => { arrive = done } } }))
    await open('/accidents')
    const before = window.history.length
    fireEvent.click(screen.getByRole('button', { name: '現在地' }))
    fireEvent.change(screen.getByLabelText('町の名前・学校の名前でさがす'), { target: { value: '水戸' } })
    fireEvent.click(await screen.findByRole('button', { name: /水戸市\s*茨城県/ }))
    act(() => arrive({ coords: { latitude: 36.381, longitude: 140.458 } } as GeolocationPosition))
    expect(await screen.findByRole('heading', { name: '水戸市で事故が多い場所' })).toBeInTheDocument()
    // もう一度押せば、現在地へ動く。前に見ていた町へ戻れるように、履歴を1つ足す
    fireEvent.click(screen.getByRole('button', { name: '現在地' }))
    act(() => arrive({ coords: { latitude: 36.381, longitude: 140.458 } } as GeolocationPosition))
    expect(await screen.findByRole('heading', { name: '現在地のまわりで事故が多い場所' })).toBeInTheDocument()
    expect(window.history.length).toBe(before + 2)
    // やめて、また入っても、同じ町の履歴を増やさない
    fireEvent.click(screen.getByRole('button', { name: 'まわりを見るのをやめる' }))
    fireEvent.click(screen.getByRole('button', { name: '現在地' }))
    act(() => arrive({ coords: { latitude: 36.381, longitude: 140.458 } } as GeolocationPosition))
    expect(await screen.findByRole('heading', { name: '現在地のまわりで事故が多い場所' })).toBeInTheDocument()
    expect(window.history.length).toBe(before + 2)
    // 待っている間に「やめる」を押したら、あとから届いた現在地で、また「まわり」に戻さない
    fireEvent.click(screen.getByRole('button', { name: '現在地' }))
    fireEvent.click(screen.getByRole('button', { name: 'まわりを見るのをやめる' }))
    act(() => arrive({ coords: { latitude: 36.382, longitude: 140.459 } } as GeolocationPosition))
    expect(screen.getByRole('heading', { name: '水戸市で事故が多い場所' })).toBeInTheDocument()
  })

  it('位置情報を断られた知らせは、町を選んだら消える', async () => {
    vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), { geolocation: { getCurrentPosition: (_: PositionCallback, fail: PositionErrorCallback) => fail({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: '' }) } }))
    await open('/accidents')
    fireEvent.click(screen.getByRole('button', { name: '現在地' }))
    expect(screen.getByRole('alert')).toHaveTextContent('位置情報')
    fireEvent.change(screen.getByLabelText('町の名前・学校の名前でさがす'), { target: { value: '水戸' } })
    fireEvent.click(await screen.findByRole('button', { name: /水戸市\s*茨城県/ }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
