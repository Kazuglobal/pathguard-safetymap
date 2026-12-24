import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  env: {} as Record<string, unknown>,
  hasContext: true,
  reserve: vi.fn(async (_count: number, _userId: string) => ({ success: true })),
}))
vi.mock("@/lib/upstash-rate-limiter", () => ({ reserveHunterCrops: mocks.reserve }))
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => {
    if (!mocks.hasContext) throw new Error("no context")
    return { env: mocks.env }
  },
}))

import { CROP_MAX_EDGE, cropArea, cropRectFor, imagesCropperFor } from "@/lib/hunter/photo-crop"

const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
const png = (w: number, h: number) =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...be32(13), 0x49, 0x48, 0x44, 0x52, ...be32(w), ...be32(h), 8, 2, 0, 0, 0])
const PHOTO = `data:image/png;base64,${Buffer.from(png(1600, 1200)).toString("base64")}`
const REGION = { x: 0.7, y: 0.4, w: 0.2, h: 0.2 }
const crop = imagesCropperFor("user-1")

/** 頼まれた切り出しを控え、size(省略時は頼まれた範囲の大きさ)の画像を返す Images の代わり。 */
function fakeImages(size?: { w: number; h: number }) {
  const asked: any[] = []
  const input = vi.fn(() => {
    let rect: any
    const chain: any = {
      transform: (options: any) => {
        asked.push(options)
        if (options.trim) rect = options.trim
        return chain
      },
      output: async () => ({ image: () => new Response(png(size?.w ?? rect.width, size?.h ?? rect.height)).body }),
    }
    return chain
  })
  return { asked, input }
}

beforeEach(() => {
  mocks.env = {}
  mocks.hasContext = true
  mocks.reserve.mockReset().mockResolvedValue({ success: true })
  vi.spyOn(console, "warn").mockImplementation(() => undefined)
})

describe("cropRectFor", () => {
  const size = { width: 1600, height: 1200 }
  it("候補より広く切り出し、写真の外へは出ない", () => {
    const rect = cropRectFor({ x: 0.9, y: 0, w: 0.1, h: 0.1 }, size)
    expect(rect.width).toBeGreaterThan(160)
    expect(rect.left + rect.width).toBeLessThanOrEqual(1600)
    expect(rect.top).toBe(0)
  })
  it("細長い候補でも、縦横の比を抑える(何の場所か分かるように)", () => {
    const rect = cropRectFor({ x: 0, y: 0.5, w: 1, h: 0.02 }, size)
    expect(rect.width / rect.height).toBeLessThanOrEqual(1.61)
  })
  it("写真全体を超えない", () => {
    expect(cropRectFor({ x: 0, y: 0, w: 1, h: 1 }, size)).toEqual({ left: 0, top: 0, width: 1600, height: 1200 })
  })
})

describe("imagesCropperFor", () => {
  it("切り出した画像と、その範囲・大きさを同じ順で返す", async () => {
    const images = fakeImages()
    mocks.env = { IMAGES: images }
    const [cut] = await crop(PHOTO, [REGION])
    const rect = cropRectFor(REGION, { width: 1600, height: 1200 })
    expect(images.asked).toEqual([{ trim: { mode: "area", ...rect } }, { width: CROP_MAX_EDGE, height: CROP_MAX_EDGE, fit: "scale-down" }])
    expect(cut!.area).toEqual(cropArea(rect, { width: 1600, height: 1200 }))
    expect(cut!.size).toEqual({ width: rect.width, height: rect.height })
    expect(cut!.dataUrl.startsWith("data:image/webp;base64,")).toBe(true)
  })

  it("切り出しに対応しない環境(写真全体が縮んで返る)は、縦横の比が同じでも拡大なしとして扱う", async () => {
    // 1600×1200 の写真全体を 1024 に縮めた大きさ。切り出し範囲(544×408)と同じ 4:3
    mocks.env = { IMAGES: fakeImages({ w: 1024, h: 768 }) }
    expect(await crop(PHOTO, [REGION])).toEqual([null])
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("unexpected size"))
  })

  it("範囲が大きくて縮めて返ってきたときは、縮んだ大きさのまま使う", async () => {
    mocks.env = { IMAGES: fakeImages({ w: 1024, h: 768 }) }
    const [cut] = await crop(PHOTO, [{ x: 0, y: 0, w: 1, h: 1 }])
    expect(cut!.size).toEqual({ width: 1024, height: 768 })
    expect(cut!.area).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })

  it("月の取り分を使い切ったら切り出さない(投稿写真の加工まで止めないため)", async () => {
    const images = fakeImages()
    mocks.env = { IMAGES: images }
    mocks.reserve.mockResolvedValue({ success: false })
    expect(await crop(PHOTO, [REGION, REGION])).toEqual([null, null])
    expect(mocks.reserve).toHaveBeenCalledWith(2, "user-1")
    expect(images.input).not.toHaveBeenCalled()
  })

  it("切り出せない環境では、取り分を減らさない", async () => {
    await crop(PHOTO, [REGION])
    expect(mocks.reserve).not.toHaveBeenCalled()
  })

  it("バインディングが無い・Worker の外・失敗・読めない写真は null(投げない)", async () => {
    expect(await crop(PHOTO, [REGION, REGION])).toEqual([null, null])
    mocks.hasContext = false
    expect(await crop(PHOTO, [REGION])).toEqual([null])
    mocks.hasContext = true
    mocks.env = { IMAGES: { input: () => { throw new Error("9412") } } }
    expect(await crop(PHOTO, [REGION])).toEqual([null])
    mocks.env = { IMAGES: fakeImages() }
    expect(await crop("data:image/png;base64,x", [REGION])).toEqual([null])
  })

  it("切り出しが返ってこないときは、時間で打ち切る", async () => {
    vi.useFakeTimers()
    try {
      const chain: any = { transform: () => chain, output: () => new Promise(() => undefined) }
      mocks.env = { IMAGES: { input: () => chain } }
      const result = crop(PHOTO, [REGION])
      await vi.advanceTimersByTimeAsync(6_000)
      expect(await result).toEqual([null])
      // 本番で毎回時間切れになっていても気づけるように、記録に残す
      expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("photo crop timed out"))
    } finally {
      vi.useRealTimers()
    }
  })
})
