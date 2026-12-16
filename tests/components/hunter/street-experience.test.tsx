import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import StreetExperience from "@/components/safety-quest/hunter/street/street-experience"
import { buildStreetScenes } from "@/lib/hunter/street-scenes"
import type { HunterDangerKind, HunterHazard } from "@/lib/hunter/types"

const control = (name: string) => screen.getByTestId("street-" + name)
const tap = (name: string) => fireEvent.click(control(name))

function start(...kinds: HunterDangerKind[]) {
  const hazards = kinds.map((kind, i): HunterHazard => ({
    id: "test-" + i, kind, type: "候補", severity: "high", confidence: 0.9,
    region: { x: 0.125, y: 0.25, w: 0.25, h: 0.5 },
    kidExplanation: "検証用の候補", safeAction: "検証用の自由入力",
  }))
  const onDone = vi.fn()
  const scenes = buildStreetScenes(hazards, null)
  render(<StreetExperience scenes={scenes} candidateCount={hazards.length}
    imageUrl="data:image/webp;base64,masked" accident={null} onDone={onDone} />)
  return { onDone, scenes }
}

describe("もしも たいけん", () => {
  it("進まずに両側を見て練習し、誤答でも答えを選び直せる", () => {
    const { scenes } = start("blind_corner")
    expect(control("evidence")).toHaveAttribute("data-status", "unknown")
    tap("go")
    expect(control("stage")).toHaveAttribute("data-phase", "approach")
    tap("stop")
    tap("right")
    tap("right")
    expect(control("reveal")).toBeDisabled()
    expect(screen.getByRole("img").getAttribute("aria-label")).not.toContain(scenes[0].reveal)
    tap("left")
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain(scenes[0].reveal)
    tap("reveal")
    tap("rush")
    expect(control("stage")).toHaveAttribute("data-phase", "reveal")
    expect(screen.queryByText("検証用の自由入力")).not.toBeInTheDocument()
    tap("decide")
    tap("replay")
    tap("stop")
    expect(control("reveal")).toBeDisabled()
  })

  it("縦長の写真の余白を避けて候補を表示し、読み込み失敗後も元の視点に戻れる", () => {
    start("parked_car_shadow")
    tap("stop")
    tap("right")
    tap("photo")
    const image = screen.getByAltText("AIと しらべた しゃしん")
    Object.defineProperties(image, { naturalWidth: { value: 400 }, naturalHeight: { value: 600 } })
    fireEvent.load(image)
    expect(control("region")).toHaveStyle({ left: "31.25%", top: "25%", width: "12.5%", height: "50%" })
    fireEvent.error(image)
    expect(screen.queryByTestId("street-region")).not.toBeInTheDocument()
    tap("resume")
    expect(control("right")).toHaveAttribute("aria-pressed", "true")
    tap("left")
    expect(control("reveal")).toBeEnabled()
  })

  it("頭上と足元の別々の場面を終え、振り返りから再挑戦できる", () => {
    start("falling_object", "flood_dip")
    for (const direction of ["up", "down"]) {
      tap("stop")
      tap(direction)
      tap("reveal")
      tap("decide")
      tap("next")
    }
    expect(control("stage")).toHaveAttribute("data-phase", "complete")
    expect(screen.getAllByRole("listitem")).toHaveLength(2)
    tap("restart")
    tap("stop")
    expect(control("up")).toBeEnabled()
    expect(control("reveal")).toBeDisabled()
  })

  it("対応する候補がなければ架空の場面を補わない", () => {
    const { onDone } = start("other")
    expect(screen.queryByTestId("street-stage")).not.toBeInTheDocument()
    tap("finish")
    expect(onDone).toHaveBeenCalledTimes(1)
  })
})
