import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ExploreCanvas } from "@/components/safety-quest/hunter/explore-canvas"
import type { HunterHazard, HunterTapOutcome } from "@/lib/hunter/types"

function hazard(id: string): HunterHazard {
  return {
    id,
    type: "見通しの悪い角",
    region: { x: 0.3, y: 0.3, w: 0.2, h: 0.2 },
    severity: "high",
    kidExplanation: "あぶないよ",
    safeAction: "とまろう",
    confidence: 0.9,
  }
}

const CONTAINER = { left: 0, top: 0, width: 400, height: 300 }

let rectSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  rectSpy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    ...CONTAINER,
    right: CONTAINER.width,
    bottom: CONTAINER.height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect)
})

afterEach(() => {
  rectSpy.mockRestore()
})

function loadImage(naturalW: number, naturalH: number) {
  const img = screen.getByAltText("つうがくろの しゃしん") as HTMLImageElement
  Object.defineProperty(img, "naturalWidth", { value: naturalW, configurable: true })
  Object.defineProperty(img, "naturalHeight", { value: naturalH, configurable: true })
  fireEvent.load(img)
}

describe("ExploreCanvas — letterbox tap correction", () => {
  it("ignores taps on the pillarbox margin of a portrait photo", () => {
    const onTap = vi.fn()
    render(
      <ExploreCanvas imageUrl="x.jpg" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} lastTap={null} lastOutcome={null} />,
    )
    // portrait 300x400 into 400x300 box → drawW=225, offsetX=87.5 (left/right bars)
    loadImage(300, 400)
    const surface = screen.getByLabelText("しゃしんの上を タップして、きけんを さがそう")
    fireEvent.click(surface, { clientX: 10, clientY: 150 }) // inside left bar
    expect(onTap).not.toHaveBeenCalled()
  })

  it("maps an in-image tap to corrected image-relative coordinates", () => {
    const onTap = vi.fn()
    render(
      <ExploreCanvas imageUrl="x.jpg" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} lastTap={null} lastOutcome={null} />,
    )
    loadImage(300, 400)
    const surface = screen.getByLabelText("しゃしんの上を タップして、きけんを さがそう")
    fireEvent.click(surface, { clientX: 200, clientY: 150 }) // center of drawn area
    expect(onTap).toHaveBeenCalledTimes(1)
    const arg = onTap.mock.calls[0][0]
    expect(arg.x).toBeCloseTo(0.5, 2)
    expect(arg.y).toBeCloseTo(0.5, 2)
  })
})

describe("ExploreCanvas — pinpoint touch", () => {
  const label = "しゃしんの上を タップして、きけんを さがそう"
  const press = { pointerId: 3, isPrimary: true, pointerType: "touch", button: 0, clientX: 123.25, clientY: 104.75 }

  it("uses the original fractional contact, not release drift or the rounded synthetic click", () => {
    const onTap = vi.fn()
    render(<ExploreCanvas imageUrl="x.jpg" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} />)
    loadImage(400, 300)
    const surface = screen.getByLabelText(label)
    fireEvent.pointerDown(surface, press)
    fireEvent.pointerUp(surface, { ...press, clientX: 127.5 })
    fireEvent.click(surface, { clientX: 128, clientY: 105 })
    expect(onTap).toHaveBeenCalledExactlyOnceWith({ x: 123.25 / 400, y: 104.75 / 300, photoAspect: 4 / 3 })
  })

  it("does not score drags returning to origin, multi-touch or interrupted touches", () => {
    const onTap = vi.fn()
    render(<ExploreCanvas imageUrl="x.jpg" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} />)
    loadImage(400, 300)
    const surface = screen.getByLabelText(label)
    for (const interrupt of [
      () => fireEvent.pointerMove(surface, { ...press, clientX: 159 }),
      () => fireEvent.pointerDown(surface, { ...press, isPrimary: false, pointerId: 4 }),
      () => fireEvent.pointerCancel(surface, press),
      () => fireEvent.lostPointerCapture(surface, press),
    ]) {
      fireEvent.pointerDown(surface, press)
      interrupt()
      fireEvent.pointerUp(surface, press)
      fireEvent.click(surface, { clientX: 124, clientY: 105 })
    }
    expect(onTap).not.toHaveBeenCalled()
  })

  it("remeasures the content box when rotating before the observer fires", () => {
    const onTap = vi.fn()
    render(<ExploreCanvas imageUrl="x.jpg" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} />)
    loadImage(400, 300)
    const surface = screen.getByLabelText(label)
    rectSpy.mockReturnValue({ left: 10.25, top: 26.5, width: 300, height: 400 } as DOMRect)
    const touch = { ...press, clientX: 10.25 + 150, clientY: 26.5 + 87.5 + 225 / 4 }
    fireEvent.pointerDown(surface, touch)
    fireEvent.pointerUp(surface, touch)
    expect(onTap).toHaveBeenCalledExactlyOnceWith({ x: 0.5, y: 0.25, photoAspect: 4 / 3 })
  })

  it("connects the original touch to a supported focus but never invents a point for an unknown location", () => {
    const props = {
      imageUrl: "x.jpg", hazards: [{ ...hazard("A"), focusPoint: { x: 0.4, y: 0.35 } }],
      foundIds: ["A"], onTap: vi.fn(), lastTap: { x: 0.3, y: 0.32 },
      lastOutcome: { result: "hit", hazardId: "A", points: 150 } as HunterTapOutcome,
    }
    const { container, rerender } = render(<ExploreCanvas {...props} />)
    loadImage(400, 300)
    expect(container.querySelector("[data-tap-point]")).toHaveAttribute("cx", "30%")
    expect(container.querySelector("[data-photo-hint]")).toBeNull()
    expect(screen.getByText("この あたりを かくにん")).toBeInTheDocument()
    rerender(<ExploreCanvas {...props} parentNotes={[{ hazardId: "A", evidence: "へいの はし", localized: true }]} />)
    expect(container.querySelector("[data-photo-hint]")).toHaveAttribute("cx", "40%")
    expect(container.querySelector("[data-touch-to-hint]")).toHaveAttribute("y2", "35%")
    expect(screen.getByText("みる ところ")).toBeInTheDocument()
  })
})

describe("ExploreCanvas — keyboard aiming", () => {
  it("taps the center with Enter, and moves the aim with the arrow keys (not stuck at the center)", () => {
    const onTap = vi.fn()
    render(<ExploreCanvas imageUrl="x.jpg" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} lastTap={null} lastOutcome={null} />)
    loadImage(400, 300)
    const surface = screen.getByLabelText("しゃしんの上を タップして、きけんを さがそう")
    fireEvent.keyDown(surface, { key: "Enter" })
    expect(onTap).toHaveBeenLastCalledWith({ x: 0.5, y: 0.5, photoAspect: 4 / 3, precise: true })
    fireEvent.keyDown(surface, { key: "ArrowLeft" })
    fireEvent.keyDown(surface, { key: "ArrowUp", shiftKey: true })
    fireEvent.keyDown(surface, { key: " " })
    const last = onTap.mock.calls[onTap.mock.calls.length - 1][0]
    expect(last.x).toBeCloseTo(0.45, 10)
    expect(last.y).toBeCloseTo(0.35, 10)
    // 操作の説明は読み上げ用の説明として付いている
    expect(surface).toHaveAccessibleDescription(/やじるしキー/)
  })

  it("does not check a spot before the photo is loaded or on key auto-repeat (no lost magnifiers)", () => {
    const onTap = vi.fn()
    render(<ExploreCanvas imageUrl="x.jpg" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} lastTap={null} lastOutcome={null} />)
    const surface = screen.getByLabelText("しゃしんの上を タップして、きけんを さがそう")
    fireEvent.keyDown(surface, { key: "Enter" })
    expect(onTap).not.toHaveBeenCalled()
    loadImage(400, 300)
    fireEvent.keyDown(surface, { key: "Enter", repeat: true })
    expect(onTap).not.toHaveBeenCalled()
    fireEvent.keyDown(surface, { key: "Enter" })
    expect(onTap).toHaveBeenCalledTimes(1)
  })
})

describe("ExploreCanvas — feedback and no auto-discovery", () => {
  it("announces a found tap and renders no marker for unfound hazards", () => {
    const outcome: HunterTapOutcome = { result: "hit", hazardId: "A", points: 150 }
    render(
      <ExploreCanvas
        imageUrl="x.jpg"
        hazards={[hazard("A"), hazard("B")]}
        foundIds={[]}
        onTap={vi.fn()}
        lastTap={{ x: 0.4, y: 0.4 }}
        lastOutcome={outcome}
      />,
    )
    // hit を渡しても、発見済みは foundIds 由来のみ(自動発見しない)
    expect(screen.queryByLabelText(/みつけた きをつけるところ/)).toBeNull()
    // 読み上げ要約に発見が反映される
    expect(screen.getByRole("status")).toHaveTextContent("みつけたね！")
  })

  it("does not give the answer away right after a hit (the reason question comes first)", () => {
    const outcome: HunterTapOutcome = { result: "hit", hazardId: "A", points: 150 }
    render(
      <ExploreCanvas
        imageUrl="x.jpg"
        hazards={[hazard("A")]}
        foundIds={["A"]}
        onTap={vi.fn()}
        lastTap={{ x: 0.4, y: 0.4 }}
        lastOutcome={outcome}
        activeHazardId="A"
      />,
    )
    // 説明は理由を答えたあと(ReasonSheet)。キャンバスには出さない
    expect(screen.queryByText("あぶないよ")).toBeNull()
    // 答え待ちの危険はスタンプではなく、ふちどりで見せる
    expect(screen.queryByLabelText(/みつけた きをつけるところ/)).toBeNull()
  })

  it("stamps a found hazard, and says when the reason was understood too", () => {
    render(
      <ExploreCanvas
        imageUrl="x.jpg"
        hazards={[hazard("A"), hazard("B")]}
        foundIds={["A", "B"]}
        understoodIds={["A"]}
        onTap={vi.fn()}
        lastTap={null}
        lastOutcome={null}
      />,
    )
    expect(screen.getByLabelText("みつけた きをつけるところ: 見通しの悪い角（りゆうも わかった）")).toBeInTheDocument()
    expect(screen.getAllByLabelText("みつけた きをつけるところ: 見通しの悪い角")).toHaveLength(1)
  })

  it("tells the child a found spot was already found instead of counting a miss", () => {
    const again: HunterTapOutcome = { result: "miss", hazardId: null, points: 0, nearestId: null, alreadyFound: true }
    render(
      <ExploreCanvas imageUrl="x.jpg" hazards={[hazard("A")]} foundIds={["A"]} onTap={vi.fn()} lastTap={{ x: 0.4, y: 0.4 }} lastOutcome={again} />,
    )
    expect(screen.getByRole("status")).toHaveTextContent("そこは もう みつけたよ！")
  })

  it("ignores taps once the round is locked (out of magnifiers)", () => {
    const onTap = vi.fn()
    render(
      <ExploreCanvas imageUrl="x.jpg" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} lastTap={null} lastOutcome={null} locked />,
    )
    loadImage(400, 300)
    const surface = screen.getByLabelText("しゃしんの上を タップして、きけんを さがそう")
    expect(surface).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(surface, { clientX: 200, clientY: 150 })
    expect(onTap).not.toHaveBeenCalled()
  })

  it("escalates to a warm + direction announcement after repeated misses", () => {
    const near = (): HunterTapOutcome => ({
      result: "near",
      hazardId: "A",
      points: 0,
      nearestId: "A",
      temperature: "warm",
      direction: "right",
    })
    const props = {
      imageUrl: "x.jpg",
      hazards: [hazard("A")],
      foundIds: [],
      onTap: vi.fn(),
      lastTap: { x: 0.1, y: 0.4 },
    }
    const { rerender } = render(<ExploreCanvas {...props} lastOutcome={near()} />)
    // 2回連続で外すと Lv1 ヒント(温度+方向)が読み上げに出る(distinct object で effect 再発火)
    rerender(<ExploreCanvas {...props} lastOutcome={near()} />)
    expect(screen.getByRole("status")).toHaveTextContent("みぎ")
  })

  it("does not escalate hints from rapid-fire misses (spam cannot pull hints)", () => {
    const spam = (): HunterTapOutcome => ({
      result: "near",
      hazardId: "A",
      points: 0,
      nearestId: "A",
      temperature: "warm",
      direction: "right",
      deliberate: false,
    })
    const props = { imageUrl: "x.jpg", hazards: [hazard("A")], foundIds: [], onTap: vi.fn(), lastTap: { x: 0.1, y: 0.4 } }
    const { rerender } = render(<ExploreCanvas {...props} lastOutcome={spam()} />)
    for (let i = 0; i < 5; i += 1) rerender(<ExploreCanvas {...props} lastOutcome={spam()} />)
    expect(screen.getByRole("status")).not.toHaveTextContent("みぎ")
    expect(screen.getByRole("status")).toHaveTextContent("おしい")
  })
})

describe("ExploreCanvas — 3ばいレンズ", () => {
  const label = "しゃしんの上を タップして、きけんを さがそう"
  const lens = () => screen.getByRole("button", { name: /3ばい レンズ/ })

  function drawSpy() {
    const drawImage = vi.fn()
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillRect: vi.fn(),
      drawImage,
    } as unknown as CanvasRenderingContext2D)
    return drawImage
  }

  afterEach(() => vi.restoreAllMocks())

  it("uses the already-rendered masked photo, never checks on zoom, drag, or exit", () => {
    const draw = drawSpy()
    const onTap = vi.fn()
    render(<ExploreCanvas imageUrl="masked" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} />)
    loadImage(400, 300)
    const surface = screen.getByLabelText(label)
    fireEvent.click(lens())
    expect(surface).toHaveFocus()
    expect(draw.mock.calls[0][0]).toBe(screen.getByAltText("つうがくろの しゃしん"))
    expect(document.querySelectorAll("img")).toHaveLength(1)
    expect(lens()).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(surface, { clientX: 160, clientY: 120 })
    fireEvent.keyDown(surface, { key: "ArrowRight" })
    fireEvent.keyDown(surface, { key: "Escape" })
    expect(lens()).toHaveAttribute("aria-pressed", "false")
    expect(onTap).not.toHaveBeenCalled()
    expect(screen.queryByText("ここを しらべる")).toBeNull()
  })

  it("keeps the chosen image point at the center of the lens and ignores portrait margins", () => {
    const draw = drawSpy()
    const onTap = vi.fn()
    render(<ExploreCanvas imageUrl="masked" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} />)
    loadImage(300, 400)
    const surface = screen.getByLabelText(label)
    surface.setPointerCapture = vi.fn()
    fireEvent.click(lens())
    const pointer = { pointerId: 7, isPrimary: true, button: 0, pointerType: "touch" }
    fireEvent.pointerDown(surface, { ...pointer, clientX: 110, clientY: 25 })
    fireEvent.pointerMove(surface, { ...pointer, clientX: 177.5, clientY: 120 })
    fireEvent.pointerMove(surface, { ...pointer, clientX: 35, clientY: 150 })
    fireEvent.pointerUp(surface, { ...pointer, clientX: 35, clientY: 150 })
    expect(onTap).not.toHaveBeenCalled()
    const [, x, y, width, height] = draw.mock.calls[draw.mock.calls.length - 1]
    expect(x + width / 2).toBeCloseTo(120, 6)
    expect(y + height / 2).toBeCloseTo(160, 6)
    fireEvent.click(screen.getByRole("button", { name: "ここを しらべる" }))
    expect(onTap).toHaveBeenCalledExactlyOnceWith({ x: 0.4, y: 0.4, photoAspect: 3 / 4, precise: true })
    expect(lens()).toHaveAttribute("aria-pressed", "false")
  })

  it("does not spend a tap on right-click or cancellation, and can aim again", () => {
    drawSpy()
    const onTap = vi.fn()
    render(<ExploreCanvas imageUrl="masked" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} />)
    loadImage(400, 300)
    const surface = screen.getByLabelText(label)
    surface.setPointerCapture = vi.fn()
    fireEvent.click(surface, { button: 2, clientX: 200, clientY: 150 })
    fireEvent.click(lens())
    const pointer = { pointerId: 7, isPrimary: true, button: 0, pointerType: "touch" }
    fireEvent.pointerDown(surface, { ...pointer, clientX: 110, clientY: 25 })
    fireEvent.pointerCancel(surface, pointer)
    fireEvent.pointerMove(surface, { ...pointer, clientX: 200, clientY: 200 })
    expect(onTap).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "ここを しらべる" }))
    expect(onTap).toHaveBeenCalledExactlyOnceWith({ x: 110 / 400, y: 25 / 300, photoAspect: 4 / 3, precise: true })
  })

  it("confirms the actual release position with one-screen-pixel fine adjustments", () => {
    drawSpy()
    const onTap = vi.fn()
    render(<ExploreCanvas imageUrl="x.jpg" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} />)
    loadImage(400, 300)
    const surface = screen.getByLabelText(label)
    fireEvent.click(lens())
    const pointer = { pointerId: 7, isPrimary: true, button: 0, pointerType: "touch" }
    fireEvent.pointerDown(surface, { ...pointer, clientX: 80, clientY: 25 })
    fireEvent.pointerMove(surface, { ...pointer, clientX: 117, clientY: 95 })
    fireEvent.pointerUp(surface, { ...pointer, clientX: 120, clientY: 102 })
    fireEvent.click(screen.getByRole("button", { name: "みぎに すこし ずらす" }))
    fireEvent.keyDown(surface, { key: "ArrowUp", altKey: true })
    expect(onTap).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText("ここを しらべる"))
    expect(onTap).toHaveBeenCalledTimes(1)
    expect(onTap.mock.calls[0][0].x).toBeCloseTo(121 / 400, 12)
    expect(onTap.mock.calls[0][0].y).toBeCloseTo(101 / 300, 12)
    expect(onTap.mock.calls[0][0].precise).toBe(true)
  })

  it("allows precise keyboard aim and requires deliberate confirmation", () => {
    drawSpy()
    const onTap = vi.fn()
    render(<ExploreCanvas imageUrl="masked" hazards={[hazard("A")]} foundIds={[]} onTap={onTap} />)
    loadImage(400, 300)
    const surface = screen.getByLabelText(label)
    fireEvent.click(lens())
    fireEvent.keyDown(surface, { key: "ArrowLeft" })
    fireEvent.keyDown(surface, { key: "Enter", repeat: true })
    expect(onTap).not.toHaveBeenCalled()
    fireEvent.keyDown(surface, { key: "Enter" })
    expect(onTap).toHaveBeenCalledExactlyOnceWith({ x: 0.5 - 0.05 / 3, y: 0.5, photoAspect: 4 / 3, precise: true })
  })

  it("prevents accidental taps during a reason question or after the last discovery", () => {
    const onTap = vi.fn()
    const props = { imageUrl: "masked", hazards: [hazard("A")], onTap }
    const { rerender } = render(<ExploreCanvas {...props} foundIds={[]} paused />)
    loadImage(400, 300)
    const surface = screen.getByLabelText(label)
    fireEvent.click(surface, { clientX: 140, clientY: 108 })
    fireEvent.keyDown(surface, { key: "Enter" })
    rerender(<ExploreCanvas {...props} foundIds={["A"]} />)
    fireEvent.click(surface, { clientX: 140, clientY: 108 })
    fireEvent.keyDown(surface, { key: "Enter" })
    expect(screen.queryByRole("button", { name: "3ばい レンズ" })).toBeNull()
    expect(onTap).not.toHaveBeenCalled()
  })
})
