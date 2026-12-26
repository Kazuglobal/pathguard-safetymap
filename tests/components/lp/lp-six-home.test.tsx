import { readFileSync } from "node:fs"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import React from "react"

import { LpClosing } from "@/components/lp/six/closing"
import { LpDaylight } from "@/components/lp/six/daylight"
import { LpHomeProvider } from "@/components/lp/six/home"
import { LpKidEyes } from "@/components/lp/six/kid-eyes"
import { LpPeople } from "@/components/lp/six/people"
import { LpPromiseCard } from "@/components/lp/six/promise-card"
import { LpTown } from "@/components/lp/six/town"
import { LpTryApp } from "@/components/lp/six/try-app"
import { LP_CARD, LP_CLOSING, LP_PEOPLE, LP_TONIGHT, LP_TRY } from "@/lib/lp-experience"
import { LP_TOWN_STORAGE_KEY, REGION_STORAGE_KEY } from "@/lib/user-region"

const state = vi.hoisted(() => ({ alerts: [] as unknown[], asked: [] as unknown[], sent: [] as unknown[][] }))
vi.mock("@/lib/analytics", () => ({ trackEvent: (...event: unknown[]) => { state.sent.push(event) } }))
vi.mock("@/hooks/use-local-safety-alerts", () => ({
  useLocalSafetyAlerts: (options: unknown) => { state.asked.push(options); return { alerts: state.alerts, isLoading: false, error: null, mutate: vi.fn() } },
}))
vi.mock("next/image", () => ({
  default: (props: React.ComponentProps<"img"> & { fill?: boolean }) => {
    const { fill: _fill, ...rest } = props
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    return <img {...rest} />
  },
}))

/** 動きを減らす設定にして、待たずに結果の場面を見る。wide は PC の幅 */
const setScreen = ({ wide = false } = {}) =>
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce") || (wide && query.includes("min-width")), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }))

/** はじめは画面に入っていると答える。scrollAway() で、すべて画面の外へ出たことにする */
const observed = new Map<VisibleObserver, Element>()
class VisibleObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  report(target: Element, isIntersecting: boolean) {
    this.callback([{ isIntersecting, intersectionRatio: isIntersecting ? 1 : 0, target } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
  observe(target: Element) { observed.set(this, target); this.report(target, true) }
  unobserve() {}
  disconnect() { observed.delete(this) }
}
const scrollAway = () => act(() => { for (const [observer, target] of [...observed]) observer.report(target, false) })

/** 本物の件数のファイルを返す */
const serveFiles = () => vi.fn(async (url: string) => {
  const file = path.join(process.cwd(), "public", String(url))
  return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(file, "utf8")) as unknown }
})

const drawn: string[] = []
beforeEach(() => {
  window.localStorage.clear()
  state.alerts = []
  state.asked = []
  state.sent = []
  drawn.length = 0
  observed.clear()
  setScreen()
  vi.stubGlobal("IntersectionObserver", VisibleObserver)
  vi.stubGlobal("fetch", serveFiles())
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined)
  const context = new Proxy({ measureText: (text: string) => ({ width: text.length * 44 }), fillText: (text: string) => { drawn.push(text) } } as Record<string, unknown>, {
    get: (target, key: string) => target[key] ?? (() => undefined),
    set: () => true,
  })
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as null)
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AA==")
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["絵"], { type: "image/png" })))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const inHome = (children: React.ReactNode) => render(<LpHomeProvider>{children}</LpHomeProvider>)
const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe("うちの町は、何時が多い？", () => {
  it("はじめは全国を見せ、町を選ぶとその町の時間と、事故マップへの入口に変わる", async () => {
    inHome(<LpTown />)
    expect(screen.getByText(/全国で、歩いている人の事故がいちばん多いのは/)).toHaveTextContent("夕方5〜6時台")
    expect(screen.getByLabelText("市区町村")).toBeDisabled()
    expect(fetch).not.toHaveBeenCalled()

    pick("都道府県", "13")
    await waitFor(() => expect(screen.getByLabelText("市区町村")).toBeEnabled())
    expect(fetch).toHaveBeenCalledWith("/data/lp/town-hours/13.json", expect.anything())
    expect(screen.getByText(/東京都で、歩いている人の事故が/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "東京都の事故マップを見る" })).toHaveAttribute("href", "/accidents?prefecture=13&participant=pedestrian")

    pick("市区町村", "13209")
    expect(screen.getByText(/町田市で、歩いている人の事故が/)).toHaveTextContent("夕方5〜6時台")
    expect(screen.getByText(/町田市の7年間の1,181件のうち、46%が/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "町田市の事故マップを見る" })).toHaveAttribute("href", "/accidents?prefecture=13&municipality=13209&participant=pedestrian")
    expect(JSON.parse(window.localStorage.getItem(LP_TOWN_STORAGE_KEY)!)).toEqual({ prefecture: "13", town: "13209" })
    // アプリの「あなたの地域」(通知などが使う)は書きかえない
    expect(window.localStorage.getItem(REGION_STORAGE_KEY)).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "自転車のとき" }))
    expect(screen.getByText(/町田市で、自転車の事故が/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "町田市の事故マップを見る" })).toHaveAttribute("href", expect.stringContaining("participant=bicycle"))
    // 選んだ町は、端末の外へ送らない
    expect(state.sent.map(([name]) => name)).toEqual(expect.arrayContaining(["lp_town_prefecture", "lp_town_choose"]))
    expect(JSON.stringify(state.sent)).not.toMatch(/13209|町田|"13"|東京/)
  })

  it("時刻はキーボードでも選べて、件数と、日の入りのあとかどうかを伝える", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T10:00:00+09:00") })
    inHome(<LpTown />)
    const slider = screen.getByRole("slider", { name: "時刻を選ぶ" })
    fireEvent.change(slider, { target: { value: "17" } })
    expect(slider).toHaveAttribute("aria-valuetext", "夕方5時台、26,151件")
    expect(screen.getByText(/もう日が沈んでいます/)).toHaveTextContent("学童や習いごとから帰る時間です。今日の東京の日の入りは16:32。")
    fireEvent.change(slider, { target: { value: "8" } })
    expect(screen.getByText(/学校へ向かう時間です/)).not.toHaveTextContent("日の入り")
    fireEvent.change(slider, { target: { value: "5" } })
    expect(screen.getByText(/まだ日が出ていません/)).toHaveTextContent("今日の東京の日の出は6:48。")
  })

  it("表で、24時間ぶんの件数を読める", () => {
    inHome(<LpTown />)
    const table = screen.getByRole("table", { hidden: true })
    expect(within(table).getAllByRole("row", { hidden: true })).toHaveLength(25)
    expect(within(table).getByText("26,186")).toBeInTheDocument()
  })

  it("件数の少ない町では、都道府県ぜんたいを見せていると伝える", async () => {
    window.localStorage.setItem(LP_TOWN_STORAGE_KEY, JSON.stringify({ prefecture: "02", town: "02443" }))
    const { unmount } = inHome(<LpTown />)
    // 主な文は都道府県のまま変わらないことがあるので、町の説明も読み上げる範囲に入っている
    expect((await screen.findByText(/田子町の歩いている人の事故は7年間で\d+件と少ないので、グラフも青森県ぜんたいです/)).closest("[aria-live]")).not.toBeNull()
    expect(screen.getByText(/青森県で、歩いている人の事故が/)).toBeInTheDocument()
    unmount()

    // 稚内市(36件)は、グラフは町のもの、多い時間は北海道で言う
    window.localStorage.setItem(LP_TOWN_STORAGE_KEY, JSON.stringify({ prefecture: "01", town: "01214" }))
    const wakkanai = inHome(<LpTown />)
    expect(await screen.findByText(/グラフは稚内市の7年間の36件です。件数が少なく、多い時間をはっきり言えないので、北海道ぜんたいで見ています/)).toBeInTheDocument()
    expect(screen.getByText(/北海道で、歩いている人の事故がいちばん多いのは/)).toBeInTheDocument()
    wakkanai.unmount()

    window.localStorage.setItem(LP_TOWN_STORAGE_KEY, JSON.stringify({ prefecture: "01", town: "01227" }))
    inHome(<LpTown />)
    expect(await screen.findByText(/歌志内市では、歩いている人の事故の記録が7年間で0件でした。グラフは北海道ぜんたいです/)).toBeInTheDocument()
  })

  it("差がはっきりしない町では、2つの時間を並べて、「いちばん」とは言わない", async () => {
    window.localStorage.setItem(LP_TOWN_STORAGE_KEY, JSON.stringify({ prefecture: "01", town: "01207" }))
    inHome(<LpTown />)
    fireEvent.click(screen.getByRole("button", { name: "自転車のとき" }))
    await waitFor(() => expect(screen.getByText(/帯広市で、自転車の事故が多いのは、/)).toHaveTextContent("帯広市で、自転車の事故が多いのは、朝7〜8時台と夕方4〜5時台。"))
  })

  it("前に選んだ町がなければ、アプリで選んだ都道府県から始める。壊れた保存は使わない", async () => {
    window.localStorage.setItem(REGION_STORAGE_KEY, "大阪府")
    const { unmount } = inHome(<LpTown />)
    expect(await screen.findByText(/大阪府で、歩いている人の事故が/)).toBeInTheDocument()
    unmount()
    window.localStorage.setItem(LP_TOWN_STORAGE_KEY, JSON.stringify({ prefecture: "99", town: "x" }))
    inHome(<LpTown />)
    expect(screen.getByText(/全国で、歩いている人の事故が/)).toBeInTheDocument()
  })

  it("件数を読み込めないときは伝えて、もう一度読める", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementationOnce(serveFiles()).mockRejectedValueOnce(new TypeError("届かない")).mockImplementation(serveFiles()))
    inHome(<LpTown />)
    pick("都道府県", "27")
    expect(await screen.findByText(/大阪府で、歩いている人の事故が/)).toBeInTheDocument()
    pick("都道府県", "13")
    expect(await screen.findByRole("alert")).toHaveTextContent("読み込めませんでした")
    // 前の県の件数を残さない
    expect(screen.getByText(/全国で、歩いている人の事故が/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }))
    expect(await screen.findByText(/東京都で、歩いている人の事故が/)).toBeInTheDocument()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("声かけ・不審者の情報は、ある県だけに、いちばん新しい記録を出す。件数は言わない(すべてを集めたものではない)", async () => {
    const alert = (day: string, city: string | null, category = "voice_call") => ({ id: day, prefecture: "茨城県", city, category, description: "", source_url: null, occurred_at: `2026-12-${day}T08:00:00+09:00`, push_notified_at: null, created_at: "" })
    inHome(<LpTown />)
    pick("都道府県", "08")
    await screen.findByText(/茨城県で、歩いている人の事故が/)
    expect(screen.queryByText(/声かけ・不審者の情報/)).toBeNull()
    expect(state.asked.at(-1)).toMatchObject({ prefecture: "茨城県", limitHours: 720, enabled: true })

    state.alerts = [alert("23", "つくば市", "other"), alert("22", "石岡市"), alert("11", "水戸市")]
    fireEvent.click(screen.getByRole("button", { name: "自転車のとき" }))
    expect(screen.getByText(/声かけ・不審者の情報/)).toHaveTextContent("AIが公表情報から集めている声かけ・不審者の情報。茨城県のいちばん新しい記録は、12月22日・石岡市です。")
    expect(screen.getByRole("link", { name: "通学路の安全ニュースで見る" })).toHaveAttribute("href", `/school-route-news?region=${encodeURIComponent("茨城県")}`)
    // 文はグラフの下にあるので、グラフが画面から外れても取り続ける(消えると、読んでいる途中で文がなくなる)
    scrollAway()
    expect(state.asked.at(-1)).toMatchObject({ prefecture: "茨城県", enabled: true })
    // 市の名前がない記録が新しければ、古い市の名前を出さずに、日付だけを言う
    state.alerts = [alert("23", null), alert("20", "石岡市")]
    fireEvent.click(screen.getByRole("button", { name: "歩いているとき" }))
    expect(screen.getByText(/声かけ・不審者の情報/)).toHaveTextContent("茨城県のいちばん新しい記録は、12月23日です。")
  })
})

describe("うちの子は、どこまで見えている？", () => {
  it("柱で学年を選ぶと目の高さと見え方が変わり、次に来たときも覚えている", async () => {
    const { unmount } = inHome(<LpKidEyes />)
    await waitFor(() => expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("1年生の目は、約105cm。"))
    expect(screen.getByText(/見えるのは、生け垣だけ/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: /4年生/ }))
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("4年生の目は、約123cm。")
    expect(screen.getByText(/赤い屋根がほんの少し/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /4年生/ })).toHaveAttribute("aria-pressed", "true")
    expect(state.sent).toEqual([["lp_kid_grade"]])

    // 大人は見くらべるためだけのもので、うちの子の学年としては覚えない
    fireEvent.click(screen.getByRole("button", { name: /大人/ }))
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("大人の目は、約150cm。")
    unmount()
    inHome(<LpKidEyes />)
    await waitFor(() => expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("4年生の目は、約123cm。"))
  })
})

describe("夕方の服", () => {
  it("服の色で見える距離と、止まれるかどうかを伝え、選んだ町の日の入りを出す", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T10:00:00+09:00") })
    window.localStorage.setItem(LP_TOWN_STORAGE_KEY, JSON.stringify({ prefecture: "47", town: "" }))
    inHome(<LpDaylight />)
    fireEvent.click(screen.getByRole("button", { name: "夕方" }))
    expect(screen.getByText(/今日の沖縄県の日の入りは/)).toHaveTextContent("17:43")
    expect(screen.getByText(/手前で見えます/).parentElement).toHaveTextContent("約26m手前で見えます。時速60kmの車は、見つけてからでは止まれません。")
    fireEvent.click(screen.getByRole("button", { name: "明るい服" }))
    expect(screen.getByText(/手前で見えます/).parentElement).toHaveTextContent("約38m手前で見えます。時速60kmの車は、見つけてからでは止まれません。")
    fireEvent.click(screen.getByRole("button", { name: "反射材" }))
    expect(screen.getByText(/手前で見えます/).parentElement).toHaveTextContent("約57m以上手前で見えます。時速60kmの車でも、手前で止まれる距離です。")
    fireEvent.click(screen.getByRole("button", { name: "朝" }))
    expect(screen.queryByRole("button", { name: "反射材" })).toBeNull()
  })
})

describe("登録する前に、さわってみる", () => {
  const start = () => fireEvent.click(screen.getByRole("button", { name: LP_TRY.play }))
  const frame = () => document.querySelector("iframe")
  /** jsdom にない showModal をまねる。本物と同じように、閉じると close の知らせを出す */
  const fakeDialog = () => {
    const showModal = vi.fn(function (this: HTMLDialogElement) { this.open = true })
    Object.assign(HTMLDialogElement.prototype, { showModal, close(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")) } })
    return showModal
  }

  it("動かしている途中で町の件数が届いても、画面を閉じたり開き直したりしない", async () => {
    fakeDialog()
    window.localStorage.setItem(LP_TOWN_STORAGE_KEY, JSON.stringify({ prefecture: "08", town: "08201" }))
    let deliver = () => undefined as void
    vi.stubGlobal("fetch", vi.fn((url: string) => new Promise((resolve) => { deliver = () => { void serveFiles()(url).then(resolve) } })))
    inHome(<LpTryApp />)
    fireEvent.click(screen.getByRole("button", { name: "安全ニュース" }))
    start()
    const before = frame()
    expect(before).toHaveAttribute("src", `/school-route-news?region=${encodeURIComponent("茨城県")}`)
    await act(async () => { deliver(); await new Promise((done) => setTimeout(done, 0)) })
    expect(frame()).toBe(before)
  })

  it("中の画面がログインへ進んだら、枠の中ではなく、ページごとその画面へ移す", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] })
    setScreen({ wide: true })
    const assign = vi.fn()
    vi.stubGlobal("location", { ...window.location, assign, origin: window.location.origin })
    inHome(<LpTryApp />)
    start()
    const inside = { pathname: "/safety-quest/adventure", search: "" }
    Object.defineProperty(frame()!, "contentWindow", { value: { location: inside } })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(assign).not.toHaveBeenCalled()
    Object.assign(inside, { pathname: "/login", search: "?next=%2Fsafety-quest%2Fhunter" })
    act(() => { vi.advanceTimersByTime(3000) })
    expect(assign.mock.calls).toEqual([["/login?next=%2Fsafety-quest%2Fhunter"]])
    // 「戻る」で帰ってきたときに、枠の中のログイン画面が残らないように、閉じてから移る
    expect(frame()).toBeNull()
    expect(screen.getByRole("button", { name: LP_TRY.play })).toBeInTheDocument()
  })

  it("押すまで本物の画面を読み込まず、PC では枠の中で動かし、止めると消える", () => {
    setScreen({ wide: true })
    inHome(<LpTryApp />)
    expect(frame()).toBeNull()
    start()
    expect(frame()).toHaveAttribute("src", "/safety-quest/adventure")
    // 押したボタンは消えるので、キーボードの人の行き先は「止める」
    expect(screen.getByRole("button", { name: LP_TRY.stop })).toHaveFocus()
    expect(screen.getByRole("status")).toHaveTextContent(LP_TRY.loading)
    fireEvent.load(frame()!)
    expect(screen.queryByRole("status")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: LP_TRY.stop }))
    expect(frame()).toBeNull()
  })

  it("スマホでは画面いっぱいに開き、閉じると紹介ページに戻る", () => {
    const showModal = fakeDialog()
    inHome(<LpTryApp />)
    start()
    expect(showModal).toHaveBeenCalledOnce()
    expect(document.documentElement.style.overflow).toBe("hidden")
    fireEvent.click(screen.getByRole("button", { name: LP_TRY.back }))
    expect(frame()).toBeNull()
    expect(document.documentElement.style.overflow).toBe("")
  })

  it("事故マップとニュースは、選んだ町で開く。選んでいなければ見本の場所で開く", async () => {
    const { unmount } = inHome(<LpTryApp />)
    fireEvent.click(screen.getByRole("button", { name: "事故マップ" }))
    expect(screen.getByRole("link", { name: LP_TRY.open })).toHaveAttribute("href", "/accidents?prefecture=13&municipality=13101&participant=pedestrian&view=map")
    fireEvent.click(screen.getByRole("button", { name: "安全ニュース" }))
    expect(screen.getByRole("link", { name: LP_TRY.open })).toHaveAttribute("href", "/school-route-news")
    unmount()

    window.localStorage.setItem(LP_TOWN_STORAGE_KEY, JSON.stringify({ prefecture: "08", town: "08201" }))
    inHome(<LpTryApp />)
    fireEvent.click(screen.getByRole("button", { name: "事故マップ" }))
    await waitFor(() => expect(screen.getByRole("link", { name: LP_TRY.open })).toHaveAttribute("href", "/accidents?prefecture=08&municipality=08201&participant=pedestrian&view=map"))
    fireEvent.click(screen.getByRole("button", { name: "安全ニュース" }))
    await waitFor(() => expect(screen.getByRole("link", { name: LP_TRY.open })).toHaveAttribute("href", `/school-route-news?region=${encodeURIComponent("茨城県")}`))
  })
})

describe("使う人は、ひとりじゃない", () => {
  it("人を選ぶと、できることと実際の画面が変わる", () => {
    render(<LpPeople headlines={[{ slug: "a", title: "新しい見本", date: "2026-12-20" }]} />)
    expect(screen.getByRole("link", { name: /新しい見本/ })).toHaveAttribute("href", "/school-route-news/a")
    for (const group of LP_PEOPLE.groups) {
      fireEvent.click(screen.getByRole("button", { name: group.label }))
      expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(group.line)
      for (const image of group.images) expect(screen.getByAltText(image.alt)).toHaveAttribute("src", image.src)
      expect(document.querySelectorAll("[aria-live] > ul > li")).toHaveLength(group.features.length)
    }
    expect(screen.queryByRole("link", { name: /新しい見本/ })).toBeNull()
  })
})

describe("うちの約束カード", () => {
  it("選んだ学年と町と質問が、カードの絵と読み上げに入る", async () => {
    window.localStorage.setItem(LP_TOWN_STORAGE_KEY, JSON.stringify({ prefecture: "13", town: "13209" }))
    window.localStorage.setItem("pathguardian:lp-grade:v1", "3")
    inHome(<LpPromiseCard />)
    const card = await screen.findByRole("img", { name: /3年生の目の高さは約117cm。町田市で、歩いている人の事故が多い時間は夕方5〜6時台。/ })
    expect(card).toHaveAccessibleName(expect.stringContaining(LP_TONIGHT.questions[0]))
    // 画像だけが残っても、何の数字か分かるように、出典と期間と「大人も含む」を入れる
    expect(LP_CARD.source).toBe("警察庁の事故データ(2019〜2025年・大人も含む)を加工")
    expect(drawn).toEqual(expect.arrayContaining(["約117cm", "夕方5〜6時台", LP_CARD.source, ...LP_CARD.promises]))
    fireEvent.click(screen.getByRole("button", { name: LP_TONIGHT.next }))
    expect(card).toHaveAccessibleName(expect.stringContaining(LP_TONIGHT.questions[1]))
  })

  it("画像つきで共有でき、共有できない端末では LINE を開く。閉じただけなら何も言わない", async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const open = vi.spyOn(window, "open").mockReturnValue(null)
    Object.assign(navigator, { canShare: () => true, share })
    inHome(<LpPromiseCard />)
    const press = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: LP_CARD.share })); await Promise.resolve() }) }
    await press()
    expect(share.mock.calls[0][0].files[0]).toBeInstanceOf(File)
    share.mockRejectedValueOnce(new DOMException("閉じた", "AbortError"))
    await press()
    expect(screen.queryByText(LP_CARD.failed)).toBeNull()
    share.mockRejectedValueOnce(new DOMException("だめ", "NotAllowedError"))
    await press()
    expect(screen.getByText(LP_CARD.failed)).toBeInTheDocument()
    Object.assign(navigator, { canShare: undefined, share: undefined })
    await press()
    expect(open.mock.calls[0][0]).toMatch(/^https:\/\/line\.me\/R\/share\?text=/)
  })

  it("画像を保存できる", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:card", revokeObjectURL: vi.fn() }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined)
    inHome(<LpPromiseCard />)
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: LP_CARD.save })); await Promise.resolve() })
    expect(click).toHaveBeenCalledOnce()
    expect(screen.getByText(LP_CARD.saved)).toBeInTheDocument()
  })
})

describe("最後の呼びかけ", () => {
  it("LINE で送る文と、リンクのコピーができる", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    render(<LpClosing />)
    const line = new URL(screen.getByRole("link", { name: LP_CLOSING.line }).getAttribute("href")!)
    expect(line.origin + line.pathname).toBe("https://line.me/R/share")
    expect(line.searchParams.get("text")).toContain("/lp")
    expect(screen.getByRole("link", { name: LP_CLOSING.tryFirst })).toHaveAttribute("href", "#try")
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: LP_CLOSING.copy })); await Promise.resolve() })
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/lp$/))
    expect(screen.getByRole("button", { name: LP_CLOSING.copied })).toBeInTheDocument()
  })
})
