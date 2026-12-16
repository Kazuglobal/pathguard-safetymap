// 位置は写真の上の目安。測量した距離・現実の進行方向ではない。
// 追加の画像送信をせず、同じ解析の根拠・座標から表示できる範囲を決める。
import type { HunterDangerKind, HunterPoint, HunterRegion } from "@/lib/hunter/types"

export const MAX_EVIDENCE_LENGTH = 60
export const CLUE_CONFIDENCE_MIN = 0.7

/** 空・英字・識別番号・不明の記述・保証は根拠として再掲しない。 */
export function safeEvidence(text: unknown): string | null {
  if (typeof text !== "string") return null
  const value = text.trim()
  if (!value || value.length > MAX_EVIDENCE_LENGTH) return null
  const key = value.normalize("NFKC").replace(/\s/g, "")
  if (/[A-Za-z0-9<>]/.test(key) || !/[ぁ-んァ-ヶ一-龠]/.test(key)) return null
  if (/わからない|分からない|不明|不確か|不鮮明|判断でき|推測|たぶん|かもしれ|おそらく|絶対|ぜったい|必ず安全/.test(key)) return null
  return value
}

export function insidePhoto(p: HunterPoint | undefined): p is HunterPoint {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y)
    && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
}

/** 指先の補正なし。元の枠の外にある点を、端に吸い寄せて正しい点にしない。 */
export function insideClue(p: HunterPoint | undefined, region: HunterRegion): p is HunterPoint {
  const eps = 1e-9
  return insidePhoto(p) && p.x >= region.x - eps && p.x <= region.x + region.w + eps
    && p.y >= region.y - eps && p.y <= region.y + region.h + eps
}

/** 証拠が単なる物の名前・座標と明白に矛盾する向きのときは一点を強調しない。 */
export function supportsClue(text: string | null, point: HunterPoint): boolean {
  if (!text) return false
  const value = text.replace(/\s/g, "")
  if (value.length < 6 || !/[がをにでとは]/.test(value)) return false
  if (point.x < 1 / 3 && /^(?:しゃしんの|写真の)?(?:右|みぎ)(?:がわ|側|の)/.test(value)) return false
  if (point.x > 2 / 3 && /^(?:しゃしんの|写真の)?(?:左|ひだり)(?:がわ|側|の)/.test(value)) return false
  return true
}

const LOOK_FOR: Record<HunterDangerKind, string> = {
  blind_corner: "かどの むこうが みえなくなる ところ",
  popout_spot: "ものかげから みちに でる ところ",
  crossing_no_signal: "みちを わたりはじめる ところ",
  turning_car: "まがる 車と あるく みちが かさなる ところ",
  narrow_sidewalk: "あるく ところが せまくなる はし",
  parked_car_shadow: "とまった 車の むこうが みえない ところ",
  falling_object: "あたまの うえに ある もの",
  flood_dip: "みずが たまりそうな ところ",
  other: "まわりと くらべて きになる ところ",
}

// 生の根拠は保護者だけ。子どもには、分類と合うときだけ固定語彙で目印を添える。
function landmark(kind: HunterDangerKind, evidence: string): string {
  const clue = evidence.replace(/\s/g, "")
  if (kind === "narrow_sidewalk" && /白線|はくせん|白い線|しろいせん/.test(clue)) return "しろい せんと みちの はしの あいだ"
  if (kind === "blind_corner" || kind === "popout_spot") {
    if (/へい|塀/.test(clue)) return "へいの はし"
    if (/かべ|壁/.test(clue)) return "かべの はし"
    if (/うえこみ|植えこみ|植え込み/.test(clue)) return "うえこみの むこう"
  }
  return LOOK_FOR[kind] ?? LOOK_FOR.other
}

export function photoClueText(p: HunterPoint, kind: HunterDangerKind = "other", evidence = ""): string {
  const x = p.x < 1 / 3 ? "ひだり" : p.x > 2 / 3 ? "みぎ" : ""
  const y = p.y < 1 / 3 ? "うえ" : p.y > 2 / 3 ? "した" : ""
  return `しゃしんの ${[x, y].filter(Boolean).join(" ") || "まんなか"}。${landmark(kind, evidence)}を みてね。`
}
