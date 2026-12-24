// =============================================
// きけんハンター 写真の見えやすさ (純粋ロジック)
// 暗すぎる・ぼけている写真は、AI がどれだけ考えても見落とす。送る前に端末の中だけで調べ、
// 撮り直すと見つけやすくなることを知らせる(止めはしない)。写真は外へ出さない。
// 基準値は、実際の通学路の写真と、それをわざと暗く・ぼかしたもので決めた。
// =============================================

export type PhotoIssue = "dark" | "blurry"

export interface PhotoStats {
  /** 明るさの平均(0〜255)。 */
  readonly brightness: number
  /** 明るいほうから 1 割のところの明るさ(0〜255)。夜でも街灯や空があれば高い。 */
  readonly highlight: number
  /** 輪郭のはっきり具合(ラプラシアンの分散)。小さいほどぼけている。 */
  readonly sharpness: number
}

/** 調べるときの長い辺。小さくしすぎると、ぼけが分からなくなる。 */
export const QUALITY_CHECK_EDGE = 640

const DARK_BRIGHTNESS = 45
const DARK_HIGHLIGHT = 110
const BLURRY_SHARPNESS = 60

/** RGBA の並び(canvas の getImageData と同じ形)から、明るさと輪郭を測る。 */
export function measurePhoto(data: ArrayLike<number>, width: number, height: number): PhotoStats {
  const gray = new Float32Array(width * height)
  const histogram = new Uint32Array(256)
  let total = 0
  for (let i = 0; i < gray.length; i += 1) {
    const v = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]
    gray[i] = v
    total += v
    histogram[Math.min(255, Math.round(v))] += 1
  }

  let highlight = 255
  for (let seen = 0; highlight > 0; highlight -= 1) {
    seen += histogram[highlight]
    if (seen >= gray.length * 0.1) break
  }

  let sum = 0
  let squares = 0
  let count = 0
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x
      const edge = gray[i - width] + gray[i + width] + gray[i - 1] + gray[i + 1] - 4 * gray[i]
      sum += edge
      squares += edge * edge
      count += 1
    }
  }
  const mean = count > 0 ? sum / count : 0
  return {
    brightness: gray.length > 0 ? total / gray.length : 0,
    highlight,
    sharpness: count > 0 ? squares / count - mean * mean : 0,
  }
}

/**
 * 見えにくい理由。無ければ null。
 * 暗い写真は輪郭も弱く出るので、暗さを先に見る(「ぼけている」と言いまちがえない)。
 */
export function photoIssue(stats: PhotoStats): PhotoIssue | null {
  if (stats.brightness < DARK_BRIGHTNESS && stats.highlight < DARK_HIGHLIGHT) return "dark"
  return stats.sharpness < BLURRY_SHARPNESS ? "blurry" : null
}

/** 調べる大きさ(長い辺を QUALITY_CHECK_EDGE 以下に縮める)。 */
export function qualityCheckSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, QUALITY_CHECK_EDGE / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}
