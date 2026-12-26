import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  detectFaces: vi.fn(),
  images: [] as Array<{ onload: (() => void) | null }>,
}))

vi.mock("@/lib/media/face-detection", () => ({
  detectFaces: mocks.detectFaces,
  releaseMediaPipeFaceDetector: vi.fn(),
}))
vi.mock("@/lib/media/canvas-mask", () => ({ applyBlurRegion: vi.fn() }))

import { MaskConfirm } from "@/components/safety-quest/hunter/mask-confirm"

class FakeImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  naturalWidth = 1200
  naturalHeight = 900
  width = 1200
  height = 900
  src = ""
  constructor() {
    mocks.images.push(this)
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.images.length = 0
  vi.stubGlobal("Image", FakeImage)
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:preview") })
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() })
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    clearRect: vi.fn(), drawImage: vi.fn(), save: vi.fn(), restore: vi.fn(), strokeRect: vi.fn(), setLineDash: vi.fn(),
  } as unknown as CanvasRenderingContext2D)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function renderLoaded() {
  render(<MaskConfirm file={new File(["x"], "photo.jpg", { type: "image/jpeg" })} onConfirm={vi.fn()} onCancel={vi.fn()} />)
  await act(async () => {
    mocks.images[mocks.images.length - 1]?.onload?.()
  })
}

describe("MaskConfirm の顔の自動検出(UIUX改装 項目57)", () => {
  it("この端末で顔を自動でさがせないときは、そう知らせ、ゆびで隠したと確かめるまで進めない", async () => {
    mocks.detectFaces.mockResolvedValue({ faces: [], available: false })
    await renderLoaded()

    expect(await screen.findByText(/かおを じどうで かくせなかったよ/)).toBeInTheDocument()
    // 「見つからなかった」とは言わない(さがせなかっただけ)
    expect(screen.queryByText(/かおは 見つからなかったよ/)).not.toBeInTheDocument()
    const cta = screen.getByRole("button", { name: /この しゃしんを つかう/ })
    expect(cta).toBeDisabled()

    fireEvent.click(screen.getByRole("checkbox", { name: /うつっている かおは ぜんぶ ゆびで かくしたよ/ }))
    expect(cta).toBeEnabled()
  })

  it("顔をさがせて、見つからなかったときは、確かめなしで進める", async () => {
    mocks.detectFaces.mockResolvedValue({ faces: [], available: true })
    await renderLoaded()

    expect(await screen.findByText(/かおは 見つからなかったよ/)).toBeInTheDocument()
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: /この しゃしんを つかう/ })).toBeEnabled()
  })
})

describe("MaskConfirm の写真の見えやすさと送る大きさ", () => {
  /** 全部同じ明るさ(v)の写真。暗さ・ぼけの判定に使う。 */
  const flatPixels = (v: number) => (_x: number, _y: number, w: number, h: number) => {
    const data = new Uint8ClampedArray(w * h * 4).fill(255)
    for (let i = 0; i < w * h; i += 1) data.set([v, v, v], i * 4)
    return { data }
  }
  function withPixels(getImageData: unknown) {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({
      clearRect: vi.fn(), drawImage: vi.fn(), save: vi.fn(), restore: vi.fn(), strokeRect: vi.fn(), setLineDash: vi.fn(), getImageData,
    } as unknown as CanvasRenderingContext2D)
  }

  it.each([[4, /すこし くらいみたい/], [128, /すこし ぼけているみたい/]])("明るさ %i の写真では、撮り直すと見つけやすいと伝え、進むのは止めない", async (v, message) => {
    withPixels(vi.fn(flatPixels(v)))
    mocks.detectFaces.mockResolvedValue({ faces: [], available: true })
    await renderLoaded()
    expect(await screen.findByRole("status")).toHaveTextContent(message)
    expect(screen.getByRole("button", { name: /この しゃしんを つかう/ })).toBeEnabled()
  })

  it("調べられない端末では何も言わない", async () => {
    withPixels(vi.fn(() => { throw new Error("tainted") }))
    mocks.detectFaces.mockResolvedValue({ faces: [], available: true })
    await renderLoaded()
    await screen.findByText(/かおは 見つからなかったよ/)
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })

  it("AI が見られる上限の大きさで書き出す(1600px に縮めない)", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/webp;base64,AAAA")
    mocks.detectFaces.mockResolvedValue({ faces: [], available: true })
    const onConfirm = vi.fn()
    render(<MaskConfirm file={new File(["x"], "photo.jpg", { type: "image/jpeg" })} onConfirm={onConfirm} onCancel={vi.fn()} />)
    const image = mocks.images[mocks.images.length - 1] as unknown as { naturalWidth: number; naturalHeight: number; onload: () => void }
    image.naturalWidth = 3024
    image.naturalHeight = 4032
    await act(async () => image.onload())
    fireEvent.click(await screen.findByRole("button", { name: /この しゃしんを つかう/ }))
    const canvas = screen.getByRole("img", { name: /ぼかしを かける しゃしん/ }) as HTMLCanvasElement
    expect([canvas.width, canvas.height]).toEqual([1659, 2212])
    expect(onConfirm).toHaveBeenCalledWith("data:image/webp;base64,AAAA", 0)
  })
})
