import type { StreetScene } from "@/lib/hunter/street-scenes"

export type Look = "left" | "right" | "up" | "down"
export type Phase = "approach" | "look" | "reveal" | "learned" | "complete"
export type Round = {
  readonly phase: Phase
  readonly index: number
  readonly look: Look | "ahead"
  readonly checked: readonly Look[]
  readonly reconsider: boolean
}

export type Choice = "stop" | "go" | Look | "reveal" | "decide" | "rush" | "next" | "replay" | "restart"

export function initialRound(index = 0): Round {
  return { phase: "approach", index, look: "ahead", checked: [], reconsider: false }
}

export function directions(scene: StreetScene): readonly Look[] {
  if (scene.actor === "object") return ["up"]
  if (scene.actor === "water") return ["down"]
  return ["left", "right"]
}

export function canReveal(scene: StreetScene, round: Round): boolean {
  return round.phase === "look" && directions(scene).every((side) => round.checked.includes(side))
}

export function visibleFrom(scene: StreetScene, look: Round["look"]): boolean {
  return look === (scene.actor === "object" ? "up" : scene.actor === "water" ? "down" : scene.side)
}

// A discrete rehearsal, not a reaction timer. Invalid or repeated inputs cannot skip a check.
// A risky choice always pauses before the hazard. No child steps into traffic, even in a replay.
export function stepStreet(scenes: readonly StreetScene[], round: Round, choice: Choice): Round {
  const scene = scenes[round.index]
  if (!scene) return round
  switch (round.phase) {
    case "approach":
      if (choice === "go") return { ...round, reconsider: true }
      if (choice === "stop") return { ...round, phase: "look", reconsider: false }
      break
    case "look":
      if (choice === "reveal" && canReveal(scene, round)) return { ...round, phase: "reveal" }
      if (choice === "left" || choice === "right" || choice === "up" || choice === "down") {
        if (!directions(scene).includes(choice)) return round
        return { ...round, look: choice, checked: round.checked.includes(choice) ? round.checked : [...round.checked, choice] }
      }
      break
    case "reveal":
      if (choice === "rush") return { ...round, reconsider: true }
      if (choice === "decide") return { ...round, phase: "learned", reconsider: false }
      break
    case "learned":
      if (choice === "replay") return initialRound(round.index)
      if (choice === "next") return round.index + 1 < scenes.length
        ? initialRound(round.index + 1)
        : { ...round, phase: "complete" }
      break
    case "complete":
      if (choice === "restart") return initialRound()
      break
  }
  return round
}

// Ground the second choice in the specific blind spot or obstacle. No free-form AI-generated instructions.
export const responses: Record<StreetScene["kind"], { decide: string; rush: string; explain: string }> = {
  blind_corner: { decide: "かどの まえで まつ", rush: "いそいで かどを まがる", explain: "かべで、むこうからも きみが 見えにくいよ。" },
  popout_spot: { decide: "かげの てまえで まつ", rush: "おとが しなければ すすむ", explain: "しずかでも、かげから 出てくるかも。" },
  parked_car_shadow: { decide: "車から はなれた みちを さがす", rush: "車の うしろから わたる", explain: "とまった 車で、むこうの みちが 見えないよ。" },
  crossing_no_signal: { decide: "てまえで まって もういちど 見る", rush: "手を あげて すぐ わたる", explain: "手を あげても、とまって くれるとは かぎらないよ。" },
  turning_car: { decide: "うしろも 見て まつ", rush: "車は まっすぐ いくと おもう", explain: "まっすぐに 見えても、まがることが あるよ。" },
  narrow_sidewalk: { decide: "車の みちから はなれて まつ", rush: "ちょっとだけ 車の みちに 出る", explain: "車の みちに 出ると、すぐ そばを とおるよ。" },
  falling_object: { decide: "はなれて おとなに しらせる", rush: "下を はしって とおる", explain: "いつ おちるか わからないから、下には いかないよ。" },
  flood_dip: { decide: "水に 入らず おとなに しらせる", rush: "あしで ふかさを しらべる", explain: "水の 下に あなが かくれているかも。" },
}
