// Editor-authored practice scene. These normalized regions are not AI detection results.
export const cornerClues = [
  {
    id: "wall",
    label: "右の へいの 角",
    outline: [[.722,.30],[.78,.21],[.88,.11],[1,.026],[1,1],[.88,1],[.78,.90],[.722,.79]],
    fact: "右に へいがあって、道の 右の 先が かくれています。",
    possibility: "見えない 右の 道から、自転車が くるかもしれません。",
    action: "車道に出る前に止まり、見える場所から左右をたしかめる。",
  },
  {
    id: "van",
    label: "左に とまっている 車",
    outline: [[0,.26],[.126,.26],[.208,.285],[.25,.36],[.264,.65],[.23,.752],[.181,.86],[.11,.883],[0,.815]],
    fact: "左に 車が とまっていて、車の むこうや 横が 見えにくくなっています。",
    possibility: "車の かげから 人が 出てきたり、左へよけられず 車道に 出てしまったりするかもしれません。",
    action: "車道へ飛び出さず、足を止める。安全に通れなければ、大人と別の道を選ぶ。",
  },
] as const

export type CornerClue = (typeof cornerClues)[number]
export type CornerClueId = CornerClue["id"]

export function clueAtCornerPoint(x: number, y: number): CornerClue | undefined {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return
  return cornerClues.find(({ outline }) => {
    let inside = false
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [ax, ay] = outline[j]
      const [bx, by] = outline[i]
      const cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax)
      if (Math.abs(cross) < 1e-9 && x >= Math.min(ax, bx) && x <= Math.max(ax, bx) &&
        y >= Math.min(ay, by) && y <= Math.max(ay, by)) return true
      if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside
    }
    return inside
  })
}
