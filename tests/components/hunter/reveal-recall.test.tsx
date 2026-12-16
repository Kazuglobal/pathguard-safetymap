import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { AnswerRevealScreen } from "@/components/safety-quest/hunter/answer-reveal/answer-reveal-screen"
import { markerPositions } from "@/components/safety-quest/hunter/answer-reveal/marker-positions"
import { buildRevealItems } from "@/lib/hunter/reveal"

const items = buildRevealItems(["かど", "みぞ"].map((type, i) => ({
  id: String(i),
  type,
  region: { x: i ? 0.7 : 0.2, y: 0.2, w: 0.2, h: 0.2 },
  severity: "medium" as const,
  kidExplanation: "しゃしんを よくみてね。",
  safeAction: "とまって たしかめよう。",
  confidence: 0.8,
})), [])

function openDetail() {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 10, y: 20, left: 10, top: 20, width: 300, height: 200, right: 310, bottom: 220, toJSON() {},
  })
  render(<AnswerRevealScreen imageUrl="x.jpg" items={items} accident={null} doneLabel="おわる" onDone={vi.fn()} />)
  const photo = screen.getByAltText("つうがくろの しゃしん")
  Object.defineProperties(photo, { naturalWidth: { value: 300 }, naturalHeight: { value: 200 } })
  fireEvent.load(photo)
  fireEvent.click(screen.getByRole("button", { name: "1ばんから みる" }))
  return photo
}

function practice() {
  fireEvent.click(screen.getByRole("button", { name: "しるしを かくして さがす" }))
  return screen.getByRole("button", { name: "おもいだした ばしょを タップ" })
}

afterEach(() => { vi.restoreAllMocks() })

describe("こたえあわせの ふりかえり", () => {
  it("hides the markers, ignores outside taps, and does not change the graded result", () => {
    openDetail()
    const surface = practice()
    expect(screen.queryByRole("button", { name: /1ばん かど/ })).toBeNull()
    fireEvent.click(surface, { clientX: 320, clientY: 60, detail: 1 })
    expect(screen.queryByText(/べつの ところ/)).toBeNull()
    fireEvent.click(surface, { clientX: 250, clientY: 80, detail: 1 })
    expect(screen.getByText(/べつの ところ/)).toBeInTheDocument()
    fireEvent.click(surface, { clientX: 100, clientY: 80, detail: 1 })
    expect(screen.getByText("おもいだせたね！")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "1ばん かど（つぎは みつけよう）" })).toHaveAttribute("aria-pressed", "true")
  })

  it("clears practice on navigation and lets the player reveal the answer without tapping", () => {
    openDetail()
    practice()
    fireEvent.click(screen.getByRole("button", { name: "つぎの きけん" }))
    expect(screen.queryByRole("button", { name: "しるしを もどす" })).toBeNull()
    practice()
    fireEvent.click(screen.getByRole("button", { name: "しるしを もどす" }))
    expect(screen.getByRole("button", { name: /2ばん みぞ/ })).toHaveAttribute("aria-pressed", "true")
    expect(screen.queryByText("おもいだせたね！")).toBeNull()
  })

  it("keeps text and number controls available if the photo fails", () => {
    const image = openDetail()
    practice()
    fireEvent.error(image)
    expect(screen.getByText(/よみこめなかったよ/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: /2ばん みぞ/ }))
    expect(screen.getByText("とまって たしかめよう。")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "しるしを かくして さがす" })).toBeNull()
  })

  it("does not equate a missing result with safety", () => {
    const done = vi.fn()
    render(<AnswerRevealScreen imageUrl="x.jpg" items={[]} accident={null} doneLabel="おわる" onDone={done} />)
    expect(screen.getByText(/きけんが ない という いみでは ないよ/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "1ばんから みる" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "おわる" }))
    expect(done).toHaveBeenCalledTimes(1)
  })
})

describe("こたえあわせの ばんごう", () => {
  it("keeps adjacent and edge targets independently tappable or docks them outside the photo", () => {
    const points = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0.01, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 1 }]
    const coords = markerPositions(points, { w: 285, h: 168 })!
    expect(coords).toHaveLength(points.length)
    for (const [i, p] of coords.entries()) {
      expect(Math.min(p.x * 285, (1 - p.x) * 285, p.y * 168, (1 - p.y) * 168)).toBeGreaterThanOrEqual(22)
      for (const q of coords.slice(i + 1)) {
        expect(Math.max(Math.abs(q.x - p.x) * 285, Math.abs(q.y - p.y) * 168)).toBeGreaterThanOrEqual(44)
      }
    }
    expect(markerPositions(points, { w: 90, h: 63 })).toBeNull()
  })
})
