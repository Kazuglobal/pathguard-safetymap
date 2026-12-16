import {
  ACCIDENT_DATA_MAX_YEAR,
  ACCIDENT_DATA_MIN_YEAR,
  formatAccidentYearWindow,
} from "@/lib/accident-stats-year-window"
import { isHunterDangerKind } from "@/lib/hunter/kid-copy"
import { DISPLAY_CONF_MIN } from "@/lib/hunter/sanitize"
import type { HunterAccidentSummary, HunterDangerKind, HunterHazard } from "@/lib/hunter/types"

type StreetKind = Exclude<HunterDangerKind, "other">
export type StreetActor = "car" | "bicycle" | "pedestrian" | "water" | "object"

/** 写真で示された方向だけを使う。壁の裏・奥行き・登場人物は練習用の仮定。 */
export interface StreetScene {
  readonly hazard: HunterHazard
  readonly kind: StreetKind
  readonly side: "left" | "right"
  readonly actor: StreetActor
  readonly title: string
  readonly hint: string
  readonly reveal: string
  readonly action: string
  readonly priorityReason: string | null
}

export interface StreetEvidence {
  readonly status: "unknown" | "none" | "records" | "demo"
  readonly title: string
  readonly detail: string
  readonly source: string
  readonly sourceUrl?: string
}

const source = "出典：警察庁 交通事故統計情報のオープンデータをもとに PathGuardian が集計"
const sourceUrl = "https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html"

/** 旧サマリの hasData:false は「集計0件」と「取得失敗」の両方。範囲がなければ数を出さない。 */
export function streetEvidence(accident: HunterAccidentSummary | null): StreetEvidence {
  const scope = accident?.coverage
  if (scope?.demo === true) {
    return { status: "demo", title: "体験用の架空データ", detail: "実在の場所や事故とは関係ありません。", source: "練習用サンプル" }
  }
  if (!scope || !accident ||
      !Number.isSafeInteger(scope.radiusMeters) || scope.radiusMeters < 1 ||
      !Number.isSafeInteger(scope.minYear) || !Number.isSafeInteger(scope.maxYear) ||
      scope.minYear < ACCIDENT_DATA_MIN_YEAR || scope.maxYear > ACCIDENT_DATA_MAX_YEAR || scope.minYear > scope.maxYear ||
      !Number.isSafeInteger(accident.totalAccidents) || accident.totalAccidents < 0 ||
      accident.hasData !== (accident.totalAccidents > 0)) {
    return {
      status: "unknown", title: "周辺の記録は未確認",
      detail: "事故件数や集計範囲が確認できないため、写真の候補だけで練習します。",
      source: "練習の順番には事故記録を使用していません",
    }
  }
  const title = `半径${scope.radiusMeters}m・${formatAccidentYearWindow(scope)}・${accident.totalAccidents}件`
  return {
    status: accident.hasData ? "records" : "none",
    title,
    detail: accident.hasData
      ? "選んだピン周辺の過去の人身事故。写真の場所で起きた事故の再現や予測ではありません。"
      : "この範囲の集計に人身事故の記録がないだけで、安全とは限りません。",
    source, sourceUrl,
  }
}

type Template = Pick<StreetScene, "title" | "actor" | "hint" | "action" | "reveal">

// 動作と声かけは監査できる定型文。AI の説明や accidentLink を行動指示にはしない。
const templates: Record<StreetKind, Template> = {
  blind_corner: {
    title: "見えない まがり角", actor: "bicycle",
    hint: "かべの むこうに なにが いるかな？",
    reveal: "かべで かくれた 自転車が 角から 出てきたね。",
    action: "角の 手前で 止まって、左右を よく 見よう。",
  },
  popout_spot: {
    title: "かげから すっと", actor: "bicycle",
    hint: "よこから なにか 出てこないかな？",
    reveal: "かげで 見えなかった 自転車が 出てきたね。",
    action: "手前で 止まって、かげの むこうと 左右を 見よう。",
  },
  parked_car_shadow: {
    title: "とまった 車の かげ", actor: "pedestrian",
    hint: "車で 見えないのは どこかな？",
    reveal: "車の かげから 人が 出てきたね。",
    action: "車の 前や うしろから わたらず、おとなと 道を えらぼう。",
  },
  crossing_no_signal: {
    title: "わたる まえに", actor: "car",
    hint: "はんたいがわからも くるかな？",
    reveal: "道を わたる さきに 車が きたね。",
    action: "手前で 止まって、左右を 見よう。車や 自転車が きたら 待とう。",
  },
  turning_car: {
    title: "まがってくる 車", actor: "car",
    hint: "前だけ 見ていて いいかな？",
    reveal: "まっすぐ いきそうな 車が まがってきたね。",
    action: "手前で 止まって、左右と うしろも 見て 待とう。",
  },
  narrow_sidewalk: {
    title: "せまい 歩道", actor: "car",
    hint: "そばを とおるのは なにかな？",
    reveal: "歩道の すぐ よこを 車が とおったね。",
    action: "車道に 出ず、はなれた ところで 待とう。",
  },
  falling_object: {
    title: "上にも ちゅうい", actor: "object",
    hint: "上から なにか おちてこないかな？",
    reveal: "上から ものが おちてきたね。",
    action: "下には いかず、はなれて おとなに しらせよう。",
  },
  flood_dip: {
    title: "水で 見えない 道", actor: "water",
    hint: "水の 下の 道は 見えるかな？",
    reveal: "水が ひろがると、道の くぼみも 見えないね。",
    action: "水に はいらず、はなれて おとなに しらせよう。",
  },
}

const bicycleReveals: Partial<Record<StreetKind, string>> = {
  crossing_no_signal: "わたる さきに 自転車が きたね。",
  narrow_sidewalk: "歩道の すぐ よこを 自転車が とおったね。",
  parked_car_shadow: "車の かげから 自転車が 出てきたね。",
}

/**
 * 本票の「人対車両」から右左折や横断中とは特定できない。
 * 一致する話題の練習順だけ変える。水害・落下物は交通事故から推測しない。
 */
function topic(kind: StreetKind, label: string): string | null {
  if (kind === "blind_corner" && /出[会合]い頭/.test(label)) return "出会い頭"
  if (kind === "popout_spot" && /飛び出|とびだし/.test(label)) return "飛び出し"
  if (kind === "turning_car" && /右折|左折/.test(label)) return "右左折"
  if (kind === "crossing_no_signal" && /横断/.test(label)) return "横断"
  if (kind === "parked_car_shadow" && /駐車車両/.test(label)) return "駐車車両"
  if (label === "人対車両" && ["crossing_no_signal", "turning_car", "narrow_sidewalk"].includes(kind)) return label
  return null
}

function photoSide({ region, focusPoint }: HunterHazard): StreetScene["side"] | null {
  if (!region) return null
  const { x, y, w, h } = region
  if (![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0 ||
      x + w > 1 + Number.EPSILON || y + h > 1 + Number.EPSILON) return null
  const inRegion = focusPoint && focusPoint.x >= x && focusPoint.x <= x + w &&
    focusPoint.y >= y && focusPoint.y <= y + h
  return (inRegion ? focusPoint.x : x + w / 2) < 0.5 ? "left" : "right"
}

/** 同じ入力なら同じ順。写真の候補が空なら、事故記録だけで場面を補わない。 */
export function buildStreetScenes(
  hazards: readonly HunterHazard[],
  accident: HunterAccidentSummary | null,
): readonly StreetScene[] {
  const { status } = streetEvidence(accident)
  const records = (status === "records" || status === "demo") && accident?.hasData ? accident : null
  const labels = records?.topAccidentTypes?.length ? records.topAccidentTypes.slice(0, 3)
    : records?.topAccidentType ? [records.topAccidentType] : []
  const prefix = status === "demo" ? "架空の例" : "周辺の記録"
  const result: { rank: number; scene: StreetScene }[] = []
  const seen = new Set<string>()

  for (const hazard of hazards) {
    const { kind, confidence, id } = hazard
    if (!id || seen.has(id) || !isHunterDangerKind(kind) || kind === "other" ||
        !Number.isFinite(confidence) || confidence < DISPLAY_CONF_MIN || confidence > 1) continue
    const side = photoSide(hazard)
    if (!side) continue
    seen.add(id)

    const template = templates[kind]
    const bicycleReveal = records?.bicycleReported ? bicycleReveals[kind] : undefined
    const bicycle = !!records?.bicycleReported && (template.actor === "bicycle" || !!bicycleReveal)
    const matches = labels.map((label) => topic(kind, label))
    const index = matches.findIndex(Boolean)
    const reason = index !== -1 ? matches[index] : bicycle ? "自転車の関与" : null
    result.push({
      rank: index !== -1 ? index : bicycle ? 3 : 4,
      scene: {
        ...template, hazard, side, kind,
        ...(bicycleReveal ? { actor: "bicycle" as const, reveal: bicycleReveal } : {}),
        priorityReason: reason ? `${prefix}「${reason}」を練習のヒントにしました。` : null,
      },
    })
  }
  return result.sort((a, b) => a.rank - b.rank).map(({ scene }) => scene)
}
