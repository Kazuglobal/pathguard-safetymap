// =============================================
// きけんハンター 正確さの採点 (純粋ロジック)
// 人が付けた正解(必ず見つけたい危険 must / あってもよい危険 ok)と、アプリの解析結果を突き合わせる。
//  - 的中: 見るべき 1 点(focus)が正解の場所の中にあり、種類も合っている
//  - 種類ちがい: 場所は合っているが、種類が合っていない
//  - 的外れ: どの正解の場所にも当たらない
//  - 見つけた割合: must のうち、的中が 1 つ以上あった割合
//  - 押して当たる割合: 的中のうち、人が「ここ」と押す点(taps)で、ゲームがその危険を見つけたことにする割合
//    (当たり枠が重なって別の危険になったら、当たりに数えない)
// =============================================

import { fitHitZones } from "@/lib/hunter/hit-zone"
import { judgeTap } from "@/lib/hunter/scoring"
import type { HunterHazard, HunterPoint } from "@/lib/hunter/types"

/** [x0, y0, x1, y1](0..1)。 */
export type TruthArea = readonly [number, number, number, number]

export interface TruthItem {
  readonly id: string
  readonly note: string
  /** 正しいとみなす種類(1 つの場所に、正しい見方が複数あることがある)。 */
  readonly kinds: readonly string[]
  readonly areas: readonly TruthArea[]
  /** 分かっている人が「ここ」と押す点([x, y]。どれか 1 つが当たればよい)。場所が線や面で決まらないものは省略。 */
  readonly taps?: readonly (readonly [number, number])[]
}

export interface PhotoTruth {
  /** リポジトリの中の写真の場所。無いときは --photos のフォルダから、同じ名前の写真を探す。 */
  readonly file?: string
  readonly must?: readonly TruthItem[]
  readonly ok?: readonly TruthItem[]
  /** 道の写真でない・暗すぎる・ぼけている。危険を 1 つも出さないのが正しい。 */
  readonly negative?: boolean
}

export type Verdict = "hit" | "wrong-kind" | "off-target"

export interface HazardVerdict {
  readonly kind: string
  readonly verdict: Verdict
  readonly truthId: string | null
  /** 正しい所を押したら当たるか。押す点を決めていない危険・的中でないものは null。 */
  readonly tapHits: boolean | null
}

export interface PhotoScore {
  readonly negative: boolean
  readonly verdicts: readonly HazardVerdict[]
  readonly mustFound: readonly string[]
  readonly mustMissed: readonly string[]
}

/** 正解の場所のふちから、これだけ外れていても同じ場所とみなす(写真の辺に対する割合)。 */
export const AREA_TOLERANCE = 0.02

function centerOf(hazard: HunterHazard): HunterPoint {
  const r = hazard.hitRegion ?? hazard.region
  return hazard.focusPoint ?? { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

function insideArea(p: HunterPoint, [x0, y0, x1, y1]: TruthArea): boolean {
  const t = AREA_TOLERANCE
  return p.x >= x0 - t && p.x <= x1 + t && p.y >= y0 - t && p.y <= y1 + t
}

/** 見るべき点が中に入る正解(here)と、そのうち種類も合うもの(match)。 */
function matchTruth(hazard: HunterHazard, items: readonly TruthItem[]) {
  const point = centerOf(hazard)
  const here = items.filter((item) => item.areas.some((area) => insideArea(point, area)))
  return { here, match: here.find((item) => item.kinds.includes(hazard.kind ?? "other")) }
}

/** 正解の場所と種類に合うか。hazards は同じ写真の危険全部(どれが当たりになるかは、ほかの危険にもよる)。 */
export function judgeHazard(
  hazard: HunterHazard,
  items: readonly TruthItem[],
  hazards: readonly HunterHazard[] = [hazard],
): HazardVerdict {
  const kind = hazard.kind ?? "other"
  const { match, here } = matchTruth(hazard, items)
  if (match) {
    // 同じ正解に当たる危険が 2 つあるときは、どちらが見つかってもよい
    const tapHits = match.taps
      ? match.taps.some(([x, y]) => {
          const { result, hazardId } = judgeTap({ x, y }, hazards, new Set())
          const got = result === "hit" ? hazards.find((h) => h.id === hazardId) : undefined
          return got !== undefined && matchTruth(got, items).match === match
        })
      : null
    return { kind, verdict: "hit", truthId: match.id, tapHits }
  }
  if (here.length > 0) return { kind, verdict: "wrong-kind", truthId: here[0].id, tapHits: null }
  return { kind, verdict: "off-target", truthId: null, tapHits: null }
}

/** 当たり枠がまだ無い候補(1 回目だけの結果)に、アプリと同じ当たり枠を付ける。 */
export function withHitZones(hazards: readonly HunterHazard[]): HunterHazard[] {
  const zones = fitHitZones(hazards.map((h) => ({ region: h.region, focus: h.focusPoint })))
  return hazards.map((h, i) => ({ ...h, hitRegion: zones[i].hitRegion, focusPoint: zones[i].focusPoint }))
}

export function scorePhoto(truth: PhotoTruth, hazards: readonly HunterHazard[]): PhotoScore {
  const must = truth.must ?? []
  // must を先に見る(同じ点が must と ok の両方に入るときは must の的中にする)
  const items = [...must, ...(truth.ok ?? [])]
  const verdicts = hazards.map((h) => judgeHazard(h, items, hazards))
  const found = new Set(verdicts.filter((v) => v.verdict === "hit").map((v) => v.truthId))
  return {
    negative: truth.negative === true,
    verdicts,
    mustFound: must.filter((m) => found.has(m.id)).map((m) => m.id),
    mustMissed: must.filter((m) => !found.has(m.id)).map((m) => m.id),
  }
}

export interface BenchSummary {
  readonly photos: number
  readonly hazards: number
  readonly hit: number
  readonly wrongKind: number
  readonly offTarget: number
  /** 出した危険のうち、場所も種類も正しかった割合。 */
  readonly precision: number | null
  /** 必ず見つけたい危険のうち、見つけた割合。 */
  readonly recall: number | null
  /** 的中のうち、正しい所を押して当たる割合(押す点を決めた危険だけで数える)。 */
  readonly tapRate: number | null
  /** 危険なし・判別できない写真のうち、危険を出してしまった枚数。 */
  readonly negativeFalseAlarms: number
  readonly negatives: number
}

export function summarizeScores(scores: readonly PhotoScore[]): BenchSummary {
  const positive = scores.filter((s) => !s.negative)
  const negative = scores.filter((s) => s.negative)
  const all = positive.flatMap((s) => s.verdicts)
  const count = (v: Verdict) => all.filter((x) => x.verdict === v).length
  const found = positive.reduce((n, s) => n + s.mustFound.length, 0)
  const must = found + positive.reduce((n, s) => n + s.mustMissed.length, 0)
  const taps = all.filter((v) => v.tapHits !== null)
  return {
    photos: scores.length,
    hazards: all.length,
    hit: count("hit"),
    wrongKind: count("wrong-kind"),
    offTarget: count("off-target"),
    precision: all.length > 0 ? count("hit") / all.length : null,
    recall: must > 0 ? found / must : null,
    tapRate: taps.length > 0 ? taps.filter((v) => v.tapHits).length / taps.length : null,
    negativeFalseAlarms: negative.filter((s) => s.verdicts.length > 0).length,
    negatives: negative.length,
  }
}
