import { describe, expect, it } from "vitest"
import { isProtectedPath } from "@/lib/auth/protected-paths"
import { clueAtCornerPoint, cornerClues } from "@/lib/hunter/corner-practice"

describe("teacher-authored blind corner", () => {
  it("recognizes two independently valid clues in one photo", () => {
    expect(clueAtCornerPoint(.74, .61)?.id).toBe("wall")
    expect(clueAtCornerPoint(.13, .56)?.id).toBe("van")
  })
  it("does not label nearby road, sky, empty space above the van or off-image taps", () => {
    for (const [x, y] of [[.5,.69],[.87,.06],[.253,.295],[.715,.61],[-.01,.8],[.8,1.02],[NaN,.5],[.7,Infinity]]) {
      expect(clueAtCornerPoint(x, y)).toBeUndefined()
    }
  })
  it("accepts the pictured edge, without expanding the region", () => {
    expect(clueAtCornerPoint(.722, .61)?.id).toBe("wall")
    expect(clueAtCornerPoint(.721, .61)).toBeUndefined()
  })
  it("keeps observed facts, possible events, and safe actions separate", () => {
    for (const clue of cornerClues) {
      expect(clue.fact).not.toMatch(/かもしれません/)
      expect(clue.possibility).toMatch(/かもしれません/)
      expect(clue.action).toMatch(/止ま|止め/)
    }
  })
  it("allows guest practice without opening the photo upload route", () => {
    expect(isProtectedPath("/safety-quest/hunter-practice")).toBe(false)
    expect(isProtectedPath("/safety-quest/hunter")).toBe(true)
  })
})
