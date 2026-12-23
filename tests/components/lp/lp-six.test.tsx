import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import React from "react"

import { LpPage } from "@/components/lp/lp-page"
import { LpDaylight } from "@/components/lp/six/daylight"
import { LpDisasterCompare } from "@/components/lp/six/disaster-compare"
import { LpEyeLevel } from "@/components/lp/six/eye-level"
import { LpFieldOfView } from "@/components/lp/six/field-of-view"
import { LP_AWARD, LP_FAQ, LP_FEATURES } from "@/lib/lp-content"
import { LP_DISASTER, LP_TONIGHT, LP_VIEW } from "@/lib/lp-experience"

vi.mock("next/image", () => ({
  default: (props: React.ComponentProps<"img"> & { fill?: boolean; priority?: boolean; unoptimized?: boolean }) => {
    const { fill: _fill, priority: _priority, unoptimized: _unoptimized, ...rest } = props
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    return <img {...rest} />
  },
}))

// 書体の読み込みは Next.js のビルドが置きかえるので、テストでは空にする
vi.mock("@/components/lp/six/font", () => ({ lpMincho: { variable: "" } }))

const HEADLINES = [{ slug: "sample", title: "見本の記事", date: "2026-12-20" }]

/** requestAnimationFrame を手で進める */
let frames: FrameRequestCallback[] = []
let clock = 0
let onFrame: (seconds: number) => void = () => undefined
const advance = (milliseconds: number) => act(() => {
  for (let passed = 0; passed < milliseconds; passed += 40) {
    clock += 40
    onFrame(0.04)
    const run = frames
    frames = []
    for (const frame of run) frame(clock)
  }
})

const setReducedMotion = (reduced: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query.includes("reduce"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }))

/** いつも画面に入っていると答える */
class VisibleObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback([{ isIntersecting: true, intersectionRatio: 1, target } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  frames = []
  clock = 0
  onFrame = () => undefined
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback))
  vi.stubGlobal("cancelAnimationFrame", () => { frames = [] })
  vi.spyOn(performance, "now").mockImplementation(() => clock)
  vi.stubGlobal("IntersectionObserver", VisibleObserver)
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined)
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined)
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined)
  setReducedMotion(false)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const press = (name: RegExp) => fireEvent.pointerDown(screen.getByRole("button", { name }), { button: 0, pointerId: 1 })
const release = (name: RegExp) => {
  const button = screen.queryByRole("button", { name })
  if (button) { fireEvent.pointerUp(button, { pointerId: 1 }); fireEvent.click(button) }
}

const FILM_SECONDS = 3
interface FakeFilm { currentTime: number; paused: boolean; ended: boolean; loaded: number; stuck: boolean; rate: number }
/** jsdom は動画を再生できないので、再生・読み込み量・時刻だけをまねる。時刻は advance() に合わせて進める */
const fakeFilms = (options: { loaded?: number; rejectPlay?: boolean; abortOnce?: boolean } = {}) => {
  const films = new Map<HTMLMediaElement, FakeFilm>()
  const of = (video: HTMLMediaElement) => {
    const found = films.get(video) ?? { currentTime: 0, paused: true, ended: false, loaded: options.loaded ?? FILM_SECONDS, stuck: false, rate: 1 }
    films.set(video, found)
    return found
  }
  const define = (name: string, get: (film: FakeFilm) => unknown, set?: (film: FakeFilm, value: number) => void) =>
    vi.spyOn(HTMLMediaElement.prototype, name as "currentTime", "get").mockImplementation(function (this: HTMLMediaElement) { return get(of(this)) as number }) &&
    set && vi.spyOn(HTMLMediaElement.prototype, name as "currentTime", "set").mockImplementation(function (this: HTMLMediaElement, value: number) { set(of(this), value) })
  define("currentTime", (film) => film.currentTime, (film, value) => { film.currentTime = value; film.ended = false })
  define("playbackRate", (film) => film.rate, (film, value) => { film.rate = value })
  define("paused", (film) => film.paused)
  define("ended", (film) => film.ended)
  define("duration", () => FILM_SECONDS)
  define("seeking", () => false)
  define("buffered", (film) => ({ length: 1, start: () => 0, end: () => film.loaded }))
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    if (options.abortOnce) {
      options.abortOnce = false
      return Promise.reject(new DOMException("中断", "AbortError"))
    }
    if (options.rejectPlay) return Promise.reject(new DOMException("断られた", "NotAllowedError"))
    of(this).paused = false
    return Promise.resolve()
  })
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) { of(this).paused = true })
  onFrame = (seconds) => {
    for (const film of films.values()) {
      if (film.paused || film.stuck || film.ended) continue
      film.currentTime = Math.min(FILM_SECONDS, film.currentTime + seconds * film.rate)
      if (film.currentTime === FILM_SECONDS) Object.assign(film, { ended: true, paused: true })
    }
  }
  return {
    get: (name: string) => of(document.querySelector<HTMLVideoElement>(`video[data-film="${name}"]`)!),
    shown: () => document.querySelector<HTMLVideoElement>('video[data-on="true"]')?.dataset.film ?? null,
  }
}
/** play() の Promise が片付くのを待つ */
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve() })
const title = () => screen.getByRole("heading", { level: 1 }).textContent
const eyeHeight = () => Number(document.querySelector("[data-step] b")?.textContent)

describe("6歳の目の高さの体験(動画)", () => {
  it("使える動画を場面ごとに見せ、最後のコマと文がそろう", async () => {
    const films = fakeFilms()
    render(<LpEyeLevel />)
    await settle()
    advance(400)
    press(/しゃがむ/)
    await settle()
    advance(2600)
    expect(title()).toBe("車が、消えた。")
    expect(films.shown()).toBe("crouch")

    fireEvent.click(screen.getByRole("button", { name: "このまま進む" }))
    expect(films.shown()).toBe("out")
    advance(3200)
    expect(title()).toBe("すぐそこに、いた。")
    expect(films.shown()).toBe("out")

    fireEvent.click(screen.getByRole("button", { name: "もどって、角で止まる" }))
    expect(films.shown()).toBeNull()
    press(/のぞく/)
    advance(2600)
    expect(title()).toBe("見えた。")
    expect(films.shown()).toBe("peek")

    // もう一度遊んでも、最初のコマから動画で始まる
    fireEvent.click(screen.getByRole("button", { name: "はじめから" }))
    expect(films.get("crouch").currentTime).toBe(0)
    advance(4000)
    press(/しゃがむ/)
    advance(400)
    expect(films.shown()).toBe("crouch")
  })

  it("離すと、動画が巻き戻って元の高さに戻る", async () => {
    const films = fakeFilms()
    render(<LpEyeLevel />)
    await settle()
    advance(4000)
    press(/しゃがむ/)
    advance(1000)
    expect(eyeHeight()).toBeLessThan(150)
    release(/しゃがむ/)
    advance(1000)
    expect([eyeHeight(), films.shown(), films.get("crouch").currentTime]).toEqual([150, null, 0])
  })

  it("読み込みが中断されただけの動画は、次に押したときに読み直して使う", async () => {
    const films = fakeFilms({ abortOnce: true })
    render(<LpEyeLevel />)
    await settle()
    advance(4000)
    press(/しゃがむ/)
    await settle()
    advance(200)
    release(/しゃがむ/)
    advance(800)
    press(/しゃがむ|押しつづけて/)
    advance(400)
    expect(films.shown()).toBe("crouch")
  })

  it("最後まで届いていない動画は使わない", async () => {
    const films = fakeFilms({ loaded: 1.3 })
    render(<LpEyeLevel />)
    await settle()
    advance(400)
    press(/しゃがむ/)
    advance(2600)
    expect([title(), films.shown()]).toEqual(["車が、消えた。", null])
  })

  it("再生を断られる端末(低電力モードなど)では、写真で最後まで進み、文と逆の絵を残さない", async () => {
    const films = fakeFilms({ rejectPlay: true })
    render(<LpEyeLevel />)
    await settle()
    advance(400)
    press(/しゃがむ/)
    await settle()
    advance(2600)
    fireEvent.click(screen.getByRole("button", { name: "角で止まる" }))
    press(/のぞく/)
    advance(2600)
    expect([title(), films.shown()]).toEqual(["見えた。", null])
  })

  it("しゃがむ途中・飛び出す途中で動画が止まっても、写真で続ける", async () => {
    const films = fakeFilms()
    render(<LpEyeLevel />)
    await settle()
    advance(4000)
    press(/しゃがむ/)
    await settle()
    advance(800)
    const before = eyeHeight()
    films.get("crouch").stuck = true
    advance(700)
    expect(films.shown()).toBeNull()
    expect(eyeHeight()).toBeLessThanOrEqual(before)
    advance(2000)
    expect(title()).toBe("車が、消えた。")

    films.get("out").stuck = true
    fireEvent.click(screen.getByRole("button", { name: "このまま進む" }))
    advance(4500)
    expect([title(), films.shown()]).toEqual(["すぐそこに、いた。", null])
  })

  it("押している途中で動画の準備ができても、最初の高さへ戻らない", async () => {
    const films = fakeFilms({ loaded: 0.5 })
    render(<LpEyeLevel />)
    await settle()
    advance(4000)
    press(/しゃがむ/)
    advance(900)
    const before = eyeHeight()
    films.get("crouch").loaded = FILM_SECONDS
    advance(120)
    expect(eyeHeight()).toBeLessThanOrEqual(before)
    expect(films.shown()).toBeNull()
  })
})

describe("長押しができない人の操作", () => {
  it("読み上げソフトなど、click だけが届く操作では、自動で最後まで進む", () => {
    render(<LpEyeLevel />)
    fireEvent.click(screen.getByRole("button", { name: /しゃがむ/ }))
    advance(3500)
    expect(title()).toBe("車が、消えた。")
  })

  it("短く2回押すと、自動で最後まで進む", () => {
    render(<LpEyeLevel />)
    advance(4000)
    for (let count = 0; count < 2; count += 1) {
      fireEvent.pointerDown(screen.getByRole("button", { name: /しゃがむ|押しつづけて/ }), { button: 0, pointerId: 1 })
      release(/しゃがむ|押しつづけて/)
    }
    advance(2600)
    expect(title()).toBe("車が、消えた。")
  })

  it("Space を押し続けて場面が変わっても、離すまでページを流さない", () => {
    render(<LpEyeLevel />)
    advance(4000)
    fireEvent.keyDown(screen.getByRole("button", { name: /しゃがむ/ }), { key: " " })
    advance(2600)
    expect(title()).toBe("車が、消えた。")
    // fireEvent は、既定の動きが止められたときに false を返す
    expect(fireEvent.keyDown(document.activeElement!, { key: " ", repeat: true })).toBe(false)
    fireEvent.keyUp(document.activeElement!, { key: " " })
    expect(fireEvent.keyDown(document.activeElement!, { key: " " })).toBe(true)
  })
})

describe("6歳の目の高さの体験(動画が読めないときの写真の重ね合わせ)", () => {
  it("押し続けるとしゃがみ、進むと車がいて、止まってのぞくと見える", () => {
    render(<LpEyeLevel />)
    advance(400)
    press(/しゃがむ/)
    advance(2400)
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("車が、消えた。")

    fireEvent.click(screen.getByRole("button", { name: "このまま進む" }))
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull()
    advance(4000)
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("すぐそこに、いた。")

    fireEvent.click(screen.getByRole("button", { name: "もどって、角で止まる" }))
    press(/のぞく/)
    advance(2400)
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("見えた。")
    expect(screen.getByRole("link", { name: "うちの子の高さで見る" })).toHaveAttribute("href", "#kid")

    fireEvent.click(screen.getByRole("button", { name: "はじめから" }))
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("6歳の目で、この道を見る。")
  })

  it("途中で離すと元の高さに戻り、短く押しただけなら「押しつづけて」と伝える", () => {
    const { container } = render(<LpEyeLevel />)
    const height = () => Number(container.querySelector("b")?.textContent)
    advance(400)
    press(/しゃがむ/)
    advance(1000)
    expect(height()).toBeLessThan(150)
    release(/しゃがむ/)
    advance(1200)
    expect(height()).toBe(150)
    press(/しゃがむ/)
    advance(80)
    release(/しゃがむ/)
    expect(screen.getByRole("button", { name: /そのまま、押しつづけてください/ })).toBeInTheDocument()
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("6歳の目で")
  })

  it("触られないときは、視線を2回だけ少し下げて戻し、動かせると伝える。押したらもう見せない", () => {
    const { unmount } = render(<LpEyeLevel />)
    const lowest = (milliseconds: number) => {
      let low = 150
      for (let passed = 0; passed < milliseconds; passed += 40) { advance(40); low = Math.min(low, eyeHeight()) }
      return low
    }
    expect(lowest(3600)).toBe(150)
    expect(lowest(2200)).toBeLessThan(145)
    expect(lowest(3400)).toBe(150)
    expect(lowest(2600)).toBeLessThan(145)
    expect(lowest(12000)).toBe(150)
    expect(title()).toBe("6歳の目で、この道を見る。")
    unmount()

    render(<LpEyeLevel />)
    advance(4600)
    expect(eyeHeight()).toBeLessThan(150)
    press(/しゃがむ/)
    advance(200)
    release(/しゃがむ/)
    advance(1200)
    expect(eyeHeight()).toBe(150)
    expect(lowest(12000)).toBe(150)
  })

  it("キーボードでも、押している間だけ進む", () => {
    render(<LpEyeLevel />)
    advance(400)
    fireEvent.keyDown(screen.getByRole("button", { name: /しゃがむ/ }), { key: " " })
    advance(2400)
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("車が、消えた。")
    // 押したボタンが消えても、フォーカスは新しい場面の文へ移る
    expect(document.activeElement).toContainElement(screen.getByRole("heading", { level: 1 }))
  })

  it("動きを減らす設定では、1回押すだけで場面が進み、動画を読み込まない", () => {
    setReducedMotion(true)
    const { container } = render(<LpEyeLevel />)
    fireEvent.click(screen.getByRole("button", { name: /しゃがむ/ }))
    fireEvent.click(screen.getByRole("button", { name: "このまま進む" }))
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("すぐそこに、いた。")
    for (const video of container.querySelectorAll("video")) expect(video).not.toHaveAttribute("src")
  })

  it("動画が壊れていても、写真の重ね合わせで進む", () => {
    const { container } = render(<LpEyeLevel />)
    for (const video of container.querySelectorAll("video")) fireEvent.error(video)
    advance(400)
    press(/しゃがむ/)
    advance(2400)
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("車が、消えた。")
  })
})

describe("見え方・帰り道・もしも", () => {
  it("大人と6歳の視野を切り替えると、角度と説明が変わる", () => {
    render(<LpFieldOfView />)
    expect(screen.getByText("左右 約150度")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "6歳" }))
    expect(screen.getByText("左右 約90度")).toBeInTheDocument()
    expect(screen.getByText("上下 約70度")).toBeInTheDocument()
    expect(screen.getByText(LP_VIEW.child.note)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: LP_VIEW.source.label })).toHaveAttribute("rel", expect.stringContaining("noopener"))
  })

  it("雨では、かさが自動で傾き、自分でもまっすぐに戻せる", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    render(<LpDaylight />)
    expect(screen.queryByRole("button", { name: "まっすぐ持つ" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "雨" }))
    expect(screen.getByRole("button", { name: "まっすぐ持つ" })).toHaveAttribute("aria-pressed", "true")
    act(() => { vi.advanceTimersByTime(1600) })
    expect(screen.getByRole("button", { name: "かさを前に傾ける" })).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(screen.getByRole("button", { name: "まっすぐ持つ" }))
    expect(screen.getByRole("button", { name: "まっすぐ持つ" })).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(screen.getByRole("button", { name: "夕方" }))
    expect(screen.queryByRole("button", { name: "まっすぐ持つ" })).toBeNull()
  })

  it("災害を選ぶと写真と行動が変わり、境目をキーボードで動かせる", () => {
    setReducedMotion(true)
    render(<LpDisasterCompare />)
    fireEvent.click(screen.getByRole("button", { name: "浸水" }))
    expect(screen.getByAltText("浸水のあとの想像図")).toHaveAttribute("src", "/images/lp/six/road-flood.webp")
    // 切り替えてすぐ見せられるように、ほかの災害の写真も先に読む(lazy のままだと、隠れている間は読まれない)
    for (const name of ["quake", "storm", "flood"]) expect(document.querySelector(`img[src$="road-${name}.webp"]`)).toHaveAttribute("loading", "eager")
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("水が来る前に、動く。")
    expect(screen.getByText(LP_DISASTER.note)).toBeInTheDocument()
    const slider = screen.getByRole("slider")
    const before = Number(slider.getAttribute("aria-valuenow"))
    fireEvent.keyDown(slider, { key: "ArrowRight" })
    expect(Number(slider.getAttribute("aria-valuenow"))).toBe(before + 4)
    fireEvent.keyDown(slider, { key: "End" })
    expect(slider).toHaveAttribute("aria-valuenow", "97")
  })
})

describe("指でなぞる操作", () => {
  const edgeOf = () => Number(screen.getByRole("slider").getAttribute("aria-valuenow"))
  const touch = (type: string, x: number, y = 0) => {
    const box = screen.getByRole("slider").parentElement!.parentElement!
    vi.spyOn(box, "getBoundingClientRect").mockReturnValue({ left: 0, width: 100 } as DOMRect)
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
    Object.defineProperties(event, { pointerType: { value: "touch" }, pointerId: { value: 1 } })
    fireEvent(box, event)
  }

  it("縦に流してページを進めるときは動かず、横になぞるか軽く押すと動く", () => {
    setReducedMotion(true)
    render(<LpDisasterCompare />)
    const before = edgeOf()
    touch("pointerdown", 80)
    touch("pointermove", 83, 40)
    touch("pointercancel", 83, 60)
    expect(edgeOf()).toBe(before)

    touch("pointerdown", 80)
    touch("pointermove", 60)
    expect(edgeOf()).toBe(60)
    touch("pointermove", 58)
    touch("pointerup", 58)
    touch("pointermove", 20)
    expect(edgeOf()).toBe(58)

    touch("pointerdown", 30)
    touch("pointerup", 30)
    expect(edgeOf()).toBe(30)
  })
})

describe("紹介HP全体", () => {
  it("構造化データに書いた機能・質問と、受賞・登録・公開ページへの入口が画面にある", () => {
    render(<LpPage headlines={HEADLINES} />)
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
    const features = document.querySelector<HTMLElement>("#features")!
    const all = [...features.querySelectorAll("details details")]
    expect(all).toHaveLength(LP_FEATURES.length)
    LP_FEATURES.forEach((feature, index) => {
      const item = within(all[index] as HTMLElement)
      expect(item.getByText(feature.title)).toBeInTheDocument()
      expect(item.getByRole("link", { hidden: true })).toHaveAttribute("href", feature.route)
    })
    for (const item of LP_FAQ) expect(screen.getByText(item.q)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /受賞の記事を読む/ })).toHaveAttribute("href", LP_AWARD.articlePath)
    expect(screen.getByRole("link", { name: "危険箇所の探し方" })).toHaveAttribute("href", "/lp/school-route-safety")
    expect(screen.getByRole("link", { name: /見本の記事/ })).toHaveAttribute("href", "/school-route-news/sample")
    for (const link of screen.getAllByRole("link", { name: /無料ではじめる/ })) expect(link).toHaveAttribute("href", "/register")
  })

  it("ページの中のリンク先が、すべて実際にある", () => {
    const { container } = render(<LpPage headlines={HEADLINES} />)
    for (const link of container.querySelectorAll('a[href^="#"]')) {
      const target = link.getAttribute("href")!
      expect(container.querySelector(target), target).not.toBeNull()
    }
  })

  it("今夜の質問を切り替えられる", () => {
    render(<LpPage headlines={[]} />)
    expect(screen.getByText(LP_TONIGHT.questions[0])).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: LP_TONIGHT.next }))
    expect(screen.getByText(LP_TONIGHT.questions[1])).toBeInTheDocument()
  })
})
