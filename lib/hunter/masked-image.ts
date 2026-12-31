// =============================================
// マスク済み写真の書き出し(きけんハンターのマスク確認画面)
// canvas で描き直すので Exif(位置情報を含む)は付かない。
// WebP を優先し、Safari のように canvas で WebP を作れない(黙って PNG を返す)ブラウザでは JPEG にする。
// PNG のままだと数 MB になって送るのが遅く、保存(lib/hunter/storage.ts は WebP と JPEG だけ)もできない。
// =============================================

import { claudeProcessedSize, type ImageSize } from "@/lib/vision/image-size"

/** 圧縮のにじみで遠くの標識や角が読めなくならないよう、報告の写真より少し高くする。 */
export const MASKED_IMAGE_QUALITY = 0.88

/**
 * AI に送る写真の大きさ。AI が縮めずにそのまま見られる上限まで細かく残す(縮小の計算は AI 側と同じ)。
 * 遠くの横断歩道・角・標識は、ここで縮めすぎると写っていても見つけられない。
 * これより大きくしても AI の側で縮められるだけなので、送る量が増えるだけになる。
 */
export function hunterPhotoSize(width: number, height: number): ImageSize {
  return claudeProcessedSize({ width, height })
}

interface EncodableCanvas {
  toDataURL(type: string, quality?: number): string
}

/** マスク済みの canvas を data URL にする(WebP、できなければ JPEG)。 */
export function encodeMaskedCanvas(canvas: EncodableCanvas): string {
  const webp = canvas.toDataURL("image/webp", MASKED_IMAGE_QUALITY)
  if (webp.startsWith("data:image/webp")) return webp
  return canvas.toDataURL("image/jpeg", MASKED_IMAGE_QUALITY)
}
