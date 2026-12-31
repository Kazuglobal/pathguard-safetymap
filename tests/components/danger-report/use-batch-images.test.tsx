import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useBatchImages } from "@/components/danger-report/use-batch-images"
import { compressImage } from "@/lib/image-utils"

const mocks = vi.hoisted(() => ({ toast: vi.fn() }))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }))
vi.mock("@/lib/image-utils", () => ({ compressImage: vi.fn(async (file: File) => file) }))
vi.mock("@/lib/disaster-scenario-prompts", () => ({
  allPrompts: ["a", "b", "flood", "d"].map((id) => ({
    id,
    name: `絵 ${id}`,
    shortName: id,
    description: "",
    prompt: `prompt ${id}`,
    targetAudience: "children",
    requiresFloodGate: id === "flood",
  })),
}))

const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init)
const made = () => json({ images: [{ dataUrl: "data:image/png;base64,AAAA" }] })
const broken = () => json({ error: "gemini: 503 overloaded" }, { status: 500 })
const hidden = () => json({ images: [], warning: "安全チェックに通りませんでした。" })
const outside = () => json({ error: "この地点は浸水想定区域外です。", reason: "outside" }, { status: 422 })
const unsure = () => json({ error: "浸水想定の確認ができません。", reason: "unavailable" }, { status: 422 })
const refused = () => json({ error: "きょうの分を使い切りました。" }, { status: 429, headers: { "Retry-After": "60" } })

const ASK_AGAIN = "失敗した画像は、時間をおいてもう一度押すと、頼み直せます。"
const USED_UP = "きょうの分を使い切りました。"
const OUTSIDE = "この地点は浸水想定区域外です。"
const STOPPED = "一括生成を途中で止めました"
const HERE: [number, number] = [139.7, 35.6]
const THERE: [number, number] = [140.1, 36.2]
const photoNamed = (name: string) => new File(["photo"], name, { type: "image/png" })

describe("useBatchImages", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    vi.spyOn(console, "warn").mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const setup = (photo: File | null = photoNamed("road.png")) => {
    let answers: Record<string, () => Response | Promise<Response>> = {}
    let asked: string[] = []
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
      const id = String((init.body as FormData).get("promptId"))
      asked.push(id)
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
      Promise.resolve().then(answers[id] ?? made).then(resolve, reject)
    })))
    let serial = 0
    const toImageFile = async (_dataUrl: string, name: string) => ({ file: photoNamed(name), blobUrl: `blob:${(serial += 1)}` })
    const hook = renderHook(
      (props: { photo: File | null; location: [number, number] | null }) => useBatchImages({ ...props, toImageFile }),
      { initialProps: { photo, location: HERE } },
    )
    const seen = () => ({
      asked: [...asked],
      toasts: mocks.toast.mock.calls.map(([toast]) => [toast.title, toast.description]),
      images: Object.fromEntries(hook.result.current.images.map((image) => [image.promptId, image.blobUrl])),
      nextCount: hook.result.current.nextCount,
    })
    const start = (next: typeof answers = {}) => {
      answers = next
      asked = []
      mocks.toast.mockClear()
      let finished = false
      void hook.result.current.generate().finally(() => { finished = true })
      return () => finished
    }
    /** ボタンを押して、終わるまで進める。next は、絵ごとの答え(書かなければ、できる) */
    const press = async (next: typeof answers = {}) => {
      await act(async () => {
        const isFinished = start(next)
        for (let step = 0; step < 50 && !isFinished(); step += 1) await vi.advanceTimersByTimeAsync(2000)
      })
      expect(hook.result.current).toMatchObject({ loading: false, progress: null })
      return seen()
    }
    /** ボタンを押して、1 枚目を頼んだところで止めておく */
    const pressOnly = async (next: typeof answers = {}) => {
      await act(async () => {
        start(next)
        await vi.advanceTimersByTimeAsync(100)
      })
    }
    return { hook, press, pressOnly, seen }
  }

  it("全部の絵を順に頼み、できた画像を見せる", async () => {
    const { hook, press } = setup()
    expect(hook.result.current.nextCount).toBe(4)
    await expect(press()).resolves.toEqual({
      asked: ["a", "b", "flood", "d"],
      toasts: [],
      images: { a: "blob:1", b: "blob:2", flood: "blob:3", d: "blob:4" },
      nextCount: 4,
    })
    expect(hook.result.current.showResults).toBe(true)
  })

  it("上限で断られたら止めて理由を伝える。もう一度押すと、できた画像を残して続きだけを頼む", async () => {
    const { press } = setup()
    await expect(press({ flood: refused })).resolves.toEqual({
      asked: ["a", "b", "flood"],
      toasts: [[STOPPED, USED_UP]],
      images: { a: "blob:1", b: "blob:2" },
      nextCount: 2,
    })
    await expect(press()).resolves.toEqual({
      asked: ["flood", "d"],
      toasts: [],
      images: { a: "blob:1", b: "blob:2", flood: "blob:3", d: "blob:4" },
      nextCount: 4,
    })
  })

  it("全部そろったあとに押すと作り直し、できた絵だけを差し替える。途中で断られても、ほかの画像は残し、次は続きから作り直す", async () => {
    const { press } = setup()
    await press()
    await expect(press({ b: refused })).resolves.toEqual({
      asked: ["a", "b"],
      toasts: [[STOPPED, USED_UP]],
      images: { a: "blob:5", b: "blob:2", flood: "blob:3", d: "blob:4" },
      nextCount: 3,
    })
    await expect(press()).resolves.toMatchObject({ asked: ["b", "flood", "d"], nextCount: 4 })
  })

  it("1 回の失敗は飛ばして続け、終わりに枚数と理由を伝える。もう一度押すと、その絵だけを頼む", async () => {
    const { press } = setup()
    // AI の側の言葉は、画面に出さない
    await expect(press({ b: broken })).resolves.toMatchObject({
      asked: ["a", "b", "flood", "d"],
      toasts: [["1枚は作れませんでした", ASK_AGAIN]],
      nextCount: 1,
    })
    // 残りが 1 枚だけのときも、黙って終わらない
    await expect(press({ b: broken })).resolves.toMatchObject({ asked: ["b"], toasts: [["1枚は作れませんでした", ASK_AGAIN]] })
    await expect(press()).resolves.toMatchObject({ asked: ["b"], toasts: [], nextCount: 4 })
  })

  it.each([
    ["AI の側の失敗", broken, ASK_AGAIN],
    ["つながらない", () => Promise.reject(new TypeError("Failed to fetch")), ASK_AGAIN],
    ["確認に通らず、見せられない", hidden, "安全チェックに通りませんでした。"],
  ])("続けて 2 回作れなかったら(%s)、残りを頼まない。次に押すと、まだ頼んでいない絵から頼む", async (_name, failure, reason) => {
    const { press } = setup()
    await expect(press({ a: failure, b: failure })).resolves.toMatchObject({
      asked: ["a", "b"],
      toasts: [[STOPPED, `続けて作れなかったので、残りは頼んでいません。 ${reason}`]],
      nextCount: 4,
    })
    const second = await press()
    expect(second.asked).toEqual(["flood", "d", "a", "b"])
    // 頼んだ順が変わっても、いつも同じ順に並べる
    expect(Object.keys(second.images)).toEqual(["a", "b", "flood", "d"])
  })

  it("毎回失敗する絵が 2 枚あっても、ほかの絵に番が回る", async () => {
    const { press } = setup()
    const always = { a: hidden, flood: hidden }
    await expect(press({ ...always, d: broken })).resolves.toMatchObject({ asked: ["a", "b", "flood", "d"], nextCount: 3 })
    await expect(press(always)).resolves.toMatchObject({ asked: ["a", "flood"], nextCount: 3 })
    await expect(press(always)).resolves.toMatchObject({ asked: ["d", "a", "flood"], nextCount: 2, images: { b: "blob:1", d: "blob:2" } })
  })

  it("あいだに 1 枚できていれば、2 回失敗しても止めない", async () => {
    await expect(setup().press({ a: broken, flood: broken })).resolves.toMatchObject({
      asked: ["a", "b", "flood", "d"],
      toasts: [["2枚は作れませんでした", ASK_AGAIN]],
    })
  })

  it("最後の 2 枚が作れなかったときは、止めたとは言わない", async () => {
    await expect(setup().press({ flood: broken, d: broken })).resolves.toMatchObject({
      asked: ["a", "b", "flood", "d"],
      toasts: [["2枚は作れませんでした", ASK_AGAIN]],
    })
  })

  it.each([
    ["先に失敗", { b: broken }, "b", `${ASK_AGAIN} ${OUTSIDE}`],
    ["あとで失敗", { d: broken }, "d", `${OUTSIDE} ${ASK_AGAIN}`],
  ])("この場所では作れない絵は、失敗と数えず、理由をそれぞれ伝え、もう頼まない(ほかの絵が%s)", async (_name, failure, failed, reasons) => {
    const { press } = setup()
    await expect(press({ ...failure, flood: outside })).resolves.toMatchObject({
      asked: ["a", "b", "flood", "d"],
      toasts: [["2枚は作れませんでした", reasons]],
      nextCount: 1,
    })
    // 残りの 1 枚を作ったら、次は全部の作り直しになることが枚数で分かる
    await expect(press()).resolves.toMatchObject({ asked: [failed], toasts: [], nextCount: 4 })
    await expect(press()).resolves.toMatchObject({ asked: ["a", "b", "flood", "d"] })
  })

  it("上限で止まったときも、それまでに作れなかった理由を一緒に伝える", async () => {
    await expect(setup().press({ b: broken, flood: outside, d: refused })).resolves.toMatchObject({
      asked: ["a", "b", "flood", "d"],
      toasts: [[STOPPED, `${USED_UP} ${ASK_AGAIN} ${OUTSIDE}`]],
      nextCount: 2,
    })
  })

  it("浸水の想定をいま確かめられないだけなら、次に押したときに頼み直す", async () => {
    const { press } = setup()
    await expect(press({ flood: unsure })).resolves.toMatchObject({ toasts: [["1枚は作れませんでした", "浸水想定の確認ができません。"]], nextCount: 1 })
    await expect(press()).resolves.toMatchObject({ asked: ["flood"], toasts: [] })
  })

  it("場所を変えて押すと、浸水の絵だけを捨てて頼み直す", async () => {
    const photo = photoNamed("road.png")
    const { hook, press } = setup(photo)
    await press({ d: broken })
    hook.rerender({ photo, location: THERE })
    expect(hook.result.current.nextCount).toBe(2)
    // 新しい場所でまだ確かめられないときも、前の場所の浸水の絵は残さない
    await expect(press({ flood: unsure })).resolves.toEqual({
      asked: ["d", "flood"],
      toasts: [["1枚は作れませんでした", "浸水想定の確認ができません。"]],
      images: { a: "blob:1", b: "blob:2", d: "blob:4" },
      nextCount: 1,
    })
    await expect(press({ flood: outside })).resolves.toMatchObject({
      asked: ["flood"],
      toasts: [["1枚は作れませんでした", OUTSIDE]],
      nextCount: 4,
    })
  })

  it("写真を替えて押すと、前の写真の画像を消して、初めから頼む", async () => {
    const { hook, press, seen } = setup()
    await press({ d: refused })
    hook.rerender({ photo: photoNamed("another.png"), location: HERE })
    // 押すまでは、前の写真の画像も見られる
    expect(seen()).toMatchObject({ images: { a: "blob:1", b: "blob:2", flood: "blob:3" }, nextCount: 4 })
    await expect(press({ b: refused })).resolves.toEqual({
      asked: ["a", "b"],
      toasts: [[STOPPED, USED_UP]],
      images: { a: "blob:4" },
      nextCount: 3,
    })
  })

  it("画像が届いたのと同時に写真を替えても、前の写真の画像を足さない", async () => {
    const { hook, pressOnly, seen } = setup()
    let deliver: (body: unknown) => void = () => undefined
    const arriving = { ok: true, status: 200, headers: new Headers(), json: () => new Promise((resolve) => { deliver = resolve }) }
    await pressOnly({ a: () => arriving as unknown as Response })
    hook.rerender({ photo: photoNamed("another.png"), location: HERE })
    await act(async () => {
      deliver({ images: [{ dataUrl: "data:image/png;base64,AAAA" }] })
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(seen()).toMatchObject({ asked: ["a"], toasts: [] })
    expect(hook.result.current.images).toEqual([])
  })

  type Hook = ReturnType<typeof setup>["hook"]
  it.each([
    ["写真を替えたら", true, (hook: Hook) => hook.rerender({ photo: photoNamed("another.png"), location: HERE })],
    ["フォームを閉じたら", false, (hook: Hook) => hook.unmount()],
    ["stop を呼んだら", true, (hook: Hook) => hook.result.current.stop()],
  ])("%s、残りを頼まず、失敗とも伝えない", async (_name, formStays, leave) => {
    const waitLong = () => act(async () => { await vi.advanceTimersByTimeAsync(10_000) })

    // 1 枚目ができて、次を頼むまでの間
    const between = setup()
    await between.pressOnly()
    expect(between.seen().asked).toEqual(["a"])
    leave(between.hook)
    await waitLong()
    expect(between.seen()).toMatchObject({ asked: ["a"], toasts: [] })

    // 1 枚目を作っている最中。頼んだ通信も止める
    const during = setup()
    await during.pressOnly({ a: () => new Promise<Response>(() => undefined) })
    const signal = vi.mocked(fetch).mock.calls[0][1]?.signal
    leave(during.hook)
    await waitLong()
    expect(signal?.aborted).toBe(true)
    expect(during.seen()).toMatchObject({ asked: ["a"], toasts: [] })
    if (formStays) expect(during.hook.result.current).toMatchObject({ loading: false, progress: null })
  })

  it("写真が無ければ頼まず、写真を読めなければ失敗と伝える", async () => {
    await expect(setup(null).press()).resolves.toMatchObject({ asked: [], toasts: [["元写真をアップロードしてください", expect.any(String)]] })
    vi.mocked(compressImage).mockRejectedValueOnce(new Error("壊れた写真です"))
    await expect(setup().press()).resolves.toMatchObject({ asked: [], toasts: [["一括生成に失敗しました", "壊れた写真です"]] })
  })
})
