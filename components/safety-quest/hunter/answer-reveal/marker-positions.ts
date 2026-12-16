import type { HunterPoint } from "@/lib/hunter/types"
import type { Size } from "@/lib/hunter/image-geometry"

/**
 * 全体図の番号の置き場所。44px のタップ面を写真の内側に置き、近い番号は
 * いちばん近い空きマスへ。指し示す実際の点は動かさない。極端に細い
 * 写真で置き切れないときは番号を写真の外のナビゲーションへ出す。
 */
export function markerPositions(points: readonly HunterPoint[], { w, h }: Size): HunterPoint[] | null {
  const columns = Math.floor(w / 48)
  const rows = Math.floor(h / 48)
  if (rows * columns < points.length) return null
  const cells = Array.from({ length: rows * columns }, (_, index) => ({
    x: (index % columns + 0.5) / columns,
    y: (Math.floor(index / columns) + 0.5) / rows,
  }))
  return points.map((p) => {
    // 少し上へずらして、見てほしい点が番号の下に隠れにくいようにする。
    const cost = (cell: HunterPoint) => {
      const dx = (cell.x - p.x) * w
      const dy = (cell.y - p.y) * h
      const occludes = points.some((a) => Math.hypot((a.x - cell.x) * w, (a.y - cell.y) * h) < 23)
      return Math.hypot(dx, dy + 18) + (occludes ? 60 : 0)
    }
    const best = cells.reduce((a, b) => cost(a) <= cost(b) ? a : b)
    cells.splice(cells.indexOf(best), 1)
    return best
  })
}
