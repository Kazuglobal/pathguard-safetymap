import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { AnswerRevealScreen } from "@/components/safety-quest/hunter/answer-reveal/answer-reveal-screen"
import { buildRevealItems } from "@/lib/hunter/reveal"

const evidence = "へいが みちの むこうを かくす"
const touch = { x: 0.25, y: 0.5 }
const hint = { x: 0.2, y: 0.55 }
const hit = { x: 0.15, y: 0.4, w: 0.12, h: 0.18 }
const id = "a"

function open(localized = true) {
  const items = buildRevealItems([{
    id, type: "かど", kind: "blind_corner", region: { x: 0.02, y: 0.3, w: 0.4, h: 0.45 },
    hitRegion: hit, focusPoint: hint, confidence: 0.8, severity: "high",
    kidExplanation: "かべの むこうが みえないよ。", safeAction: "かどの てまえで とまろう。",
  }], [{ hazardId: id, understood: true }], [{ hazardId: id, evidence, localized: localized ? true : undefined }],
  { taps: [touch], outcomes: [{ result: "hit", hazardId: id, points: 150 }] })
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 0, y: 0, left: 0, top: 0, width: 340, height: 240, right: 340, bottom: 240, toJSON() {},
  })
  const { container } = render(<AnswerRevealScreen imageUrl="local.jpg" items={items} accident={null} doneLabel="おわる" onDone={vi.fn()} />)
  const photo = screen.getByAltText("つうがくろの しゃしん")
  Object.defineProperties(photo, { naturalWidth: { value: 480 }, naturalHeight: { value: 960 } })
  fireEvent.load(photo)
  fireEvent.click(screen.getByRole("button", { name: /1ばんから みる/ }))
  return { container, photo }
}

afterEach(() => { vi.restoreAllMocks() })

describe("こたえあわせで実際のタップと目印を見分ける", () => {
  it("zooms the image, the raw tap and the AI hint in one letterbox-corrected portrait layer", () => {
    const { container, photo } = open()
    const layer = photo.parentElement!
    expect(layer.parentElement).toHaveStyle({ left: "110px", width: "120px" })
    expect(layer.querySelector("[data-touch-pin]")).toHaveAttribute("cx", "25%")
    expect(layer.querySelector("[data-photo-hint]")).toHaveAttribute("cx", "20%")
    expect(layer.querySelector("[data-touch-to-hint]")).toHaveAttribute("y1", "50%")
    expect(screen.queryByText(evidence)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /しるしを かくして/ }))
    expect(container.querySelector("[data-touch-pin],[data-photo-hint]")).toBeNull()
    expect(screen.queryByText("みる ところ")).toBeNull()
    const surface = screen.getByRole("button", { name: /おもいだした ばしょ/ })
    // x=.35 は元の大きい枠には入るが、実際に探す小さい枠の外。
    fireEvent.click(surface, { clientX: 119, clientY: 120, detail: 1 })
    expect(screen.getByText(/べつの ところ/)).toBeInTheDocument()
    fireEvent.click(surface, { clientX: 68, clientY: 120, detail: 1 })
    expect(screen.getByText(/おもいだせたね/)).toBeInTheDocument()
    expect(container.querySelector("[data-touch-pin]")).toHaveAttribute("cx", "20%")
    fireEvent.click(screen.getByRole("button", { name: /ぜんたいを/ }))
    fireEvent.click(screen.getByRole("button", { name: /1ばんから みる/ }))
    expect(container.querySelector("[data-touch-pin]")).toHaveAttribute("cx", "25%")
  })

  it("shows only the player's actual touch and the approximate area if evidence is uncertain", () => {
    const { container } = open(false)
    expect(screen.getByText("この あたりを かくにん")).toBeInTheDocument()
    expect(container.querySelector("[data-touch-pin]")).toBeInTheDocument()
    expect(container.querySelector("[data-photo-hint],[data-touch-to-hint]")).toBeNull()
    fireEvent.click(screen.getByRole("switch"))
    expect(screen.getByText(/一点までは絞れない/)).toBeInTheDocument()
  })
})
