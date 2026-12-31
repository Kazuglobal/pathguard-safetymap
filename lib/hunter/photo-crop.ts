// =============================================
// きけんハンター 写真の一部を切り出す(2 回目の「見直す」で、候補のまわりを拡大して見せる)
// 細かい所は、切り出して見せるほうが正確に見える(公式「Coordinates and bounding boxes」)。
// 本番は Cloudflare Images のバインディングで切り出す。使えない環境・失敗・時間切れ・月の取り分の使い切りは
// null を返し、呼び出し側は写真全体だけで見直す(遊びは止めない)。切り出した画像は保存しない。
// =============================================

import { getCloudflareContext } from "@opennextjs/cloudflare"

import type { HunterRegion } from "@/lib/hunter/types"
import { reserveHunterCrops } from "@/lib/upstash-rate-limiter"
import { parseImageDataUrl, readImageHeader, readImageSize, type ImageSize } from "@/lib/vision/image-size"

/** 切り出した 1 枚。 */
export interface PhotoCrop {
  readonly dataUrl: string
  /** 写真のどこを切り出したか(0..1)。切り出した画像の中の位置を、写真全体の位置へ直すのに使う。 */
  readonly area: HunterRegion
  /** 切り出した画像の大きさ(ピクセル)。 */
  readonly size: ImageSize
}

/** 写真(data URL)から regions を切り出す。切り出せなかったものは null(同じ順・同じ数)。 */
export type PhotoCropper = (image: string, regions: readonly HunterRegion[]) => Promise<readonly (PhotoCrop | null)[]>

/** 候補の枠に対して、まわりをどれだけ広く切り出すか。 */
const CONTEXT_SCALE = 1.7
/** 切り出す範囲の最小の辺(写真の辺に対する割合)。小さすぎると何の場所か分からなくなる。 */
const MIN_CROP_SIDE = 0.26
/** 切り出しの縦横の比の上限(細長すぎる切り出しを避ける)。 */
const MAX_CROP_ASPECT = 1.6
/** 送る画像の長い辺の上限。 */
export const CROP_MAX_EDGE = 1024
const CROP_QUALITY = 82
const CROP_TIMEOUT_MS = 5_000

export interface PixelRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/** 候補の枠を、まわりの様子が分かる広さまで広げた切り出し範囲(ピクセル)。写真の外へは出ない。 */
export function cropRectFor(region: HunterRegion, size: ImageSize): PixelRect {
  let w = Math.max(region.w * CONTEXT_SCALE, MIN_CROP_SIDE) * size.width
  let h = Math.max(region.h * CONTEXT_SCALE, MIN_CROP_SIDE) * size.height
  if (w / h > MAX_CROP_ASPECT) h = w / MAX_CROP_ASPECT
  else if (h / w > MAX_CROP_ASPECT) w = h / MAX_CROP_ASPECT
  const width = Math.max(1, Math.round(Math.min(w, size.width)))
  const height = Math.max(1, Math.round(Math.min(h, size.height)))
  const place = (center: number, length: number, full: number) => Math.round(Math.max(0, Math.min(center - length / 2, full - length)))
  return {
    left: place((region.x + region.w / 2) * size.width, width, size.width),
    top: place((region.y + region.h / 2) * size.height, height, size.height),
    width,
    height,
  }
}

/** 切り出し範囲を 0..1 にする。 */
export function cropArea(rect: PixelRect, size: ImageSize): HunterRegion {
  return { x: rect.left / size.width, y: rect.top / size.height, w: rect.width / size.width, h: rect.height / size.height }
}

interface CropTransformer {
  transform(options: { trim?: PixelRect & { mode: "area" }; width?: number; height?: number; fit?: "scale-down" }): CropTransformer
  output(options: { format: "image/webp"; quality: number }): Promise<{ image(): ReadableStream<Uint8Array> }>
}
interface CropBinding {
  input(stream: ReadableStream<Uint8Array>): CropTransformer
}

function imagesBinding(): CropBinding | null {
  try {
    const { env } = getCloudflareContext()
    return (env as unknown as { IMAGES?: CropBinding }).IMAGES ?? null
  } catch {
    return null // 手元の開発・テストには Worker の環境が無い
  }
}

/** 頼んだ範囲どおりに切り出せたか(切り出しに対応しない環境は写真全体を縮めて返すので、大きさで見分ける)。 */
function matchesRect(size: ImageSize, rect: PixelRect): boolean {
  const scale = Math.min(1, CROP_MAX_EDGE / Math.max(rect.width, rect.height))
  const close = (actual: number, expected: number) => Math.abs(actual - expected) <= Math.max(2, expected * 0.02)
  return close(size.width, rect.width * scale) && close(size.height, rect.height * scale)
}

function withTimeout<T>(work: Promise<T>, ms: number, onTimeout: () => T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(onTimeout()), ms)
  })
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer))
}

/** Cloudflare Images で切り出す。userId は、1 人が 1 日に使う枚数を数えるためだけに使う。 */
export const imagesCropperFor = (userId: string): PhotoCropper => async (image, regions) => {
  const none = regions.map(() => null)
  const binding = imagesBinding()
  const parsed = binding ? parseImageDataUrl(image) : null
  const size = parsed ? readImageSize(parsed) : null
  if (!binding || !parsed || !size) return none
  const bytes = new Uint8Array(Buffer.from(parsed.base64, "base64"))

  const cropOne = async (region: HunterRegion): Promise<PhotoCrop | null> => {
    try {
      const rect = cropRectFor(region, size)
      const source = new Response(bytes).body
      if (!source) return null
      const result = await binding
        .input(source)
        .transform({ trim: { mode: "area", ...rect } })
        .transform({ width: CROP_MAX_EDGE, height: CROP_MAX_EDGE, fit: "scale-down" })
        .output({ format: "image/webp", quality: CROP_QUALITY })
      const base64 = Buffer.from(await new Response(result.image()).arrayBuffer()).toString("base64")
      const cropSize = readImageHeader(base64)?.size
      if (!cropSize || !matchesRect(cropSize, rect)) {
        console.warn("[hunter] photo crop returned an unexpected size")
        return null
      }
      return { dataUrl: `data:image/webp;base64,${base64}`, area: cropArea(rect, size), size: cropSize }
    } catch (err) {
      console.warn(`[hunter] photo crop failed (${err instanceof Error ? err.name : "error"})`)
      return null
    }
  }
  const cropAll = async () => {
    const budget = await reserveHunterCrops(regions.length, userId)
    if (!budget.success) {
      console.warn("[hunter] photo crop skipped (budget)")
      return none
    }
    return Promise.all(regions.map(cropOne))
  }
  return withTimeout(cropAll(), CROP_TIMEOUT_MS, () => {
    console.warn("[hunter] photo crop timed out")
    return none
  })
}
