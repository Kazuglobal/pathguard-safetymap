// =============================================
// きけんハンター 子ども向け語彙の単一の真実 (純粋・定数のみ)
// AIスキーマ(ai-schema) / バリデーション(validation) / サニタイズ(sanitize) /
// クイズ(quiz-bank) が共有する「危険の種類」と、その検証済み子ども向け文。
//
// 設計方針:
// - kind は英語enum(ロジック/分析用)。画面には出さない。
// - 表示ラベル・理由・行動の文は、必ず furigana 辞書(lib/hunter/furigana.ts)でルビが付く漢字だけで書く。
// - 子どもに見せる文は AI に書かせない。ここと kid-phrases.ts・quiz-bank.ts の確かめた言葉だけを使う。
// =============================================

import type { RiskSeverity } from "@/lib/hazard-game-types"

/** 通学路で「立ち止まって確かめるべき状況」の種類 (閉じた語彙)。見分け方は lib/hunter/kind-guide.ts。 */
export const KID_DANGER_KINDS = [
  "blind_corner", // 見通しの悪い角
  "popout_spot", // 物陰からの飛び出し地点
  "driveway", // 車の出入口(車庫・駐車場・空き地)
  "crossing_no_signal", // 信号のない横断
  "turning_car", // 曲がってくる車(右左折・内輪差)
  "no_sidewalk", // 歩道のない道(路側帯だけの道もふくむ)
  "narrow_sidewalk", // せまい歩道
  "parked_car_shadow", // 停車中の車のかげ(死角)
  "open_ditch", // ふたの無いみぞ・大きな段差
  "flood_dip", // 水がたまりやすい所
  "construction", // 工事中・通れない所
  "railway_crossing", // ふみきり
  "falling_object", // たおれる・落ちてくるもの
  "other", // その他(分類不能)
] as const

export type HunterDangerKind = (typeof KID_DANGER_KINDS)[number]

const KIND_SET: ReadonlySet<string> = new Set(KID_DANGER_KINDS)

/** 文字列が既知の kind か判定する。未知は false。 */
export function isHunterDangerKind(value: unknown): value is HunterDangerKind {
  return typeof value === "string" && KIND_SET.has(value)
}

/** 未知の kind を "other" に矯正する。 */
export function normalizeKind(value: unknown): HunterDangerKind {
  return isHunterDangerKind(value) ? value : "other"
}

/** kind -> 画面表示用のやさしいラベル (furigana 辞書でルビが付く漢字のみ)。 */
export const KID_LABEL_BY_KIND: Readonly<Record<HunterDangerKind, string>> = {
  blind_corner: "見通しの悪い角",
  popout_spot: "飛び出しに注意",
  driveway: "車の出入口",
  crossing_no_signal: "信号のない横断",
  turning_car: "曲がってくる車",
  no_sidewalk: "歩道のない道",
  narrow_sidewalk: "せまい歩道",
  parked_car_shadow: "車のかげ",
  open_ditch: "みぞ・だんさ",
  flood_dip: "水がたまる道",
  construction: "こうじの道",
  railway_crossing: "ふみきり",
  falling_object: "落ちてくるもの",
  other: "気をつけるところ",
}

/**
 * kind -> つぎに すること(確かめた文)。行動の指示はまちがうと実害があるので、AI の文は使わない。
 * 「なぜ止まるのか」の文は、写真の場所と物を入れて kid-phrases.ts が組み立てる。
 */
export const KID_ACTION_BY_KIND: Readonly<Record<HunterDangerKind, string>> = {
  blind_corner: "いちど 止まって、左右を よく 見よう。",
  popout_spot: "とまって、車が 来ないか 確かめよう。",
  driveway: "手前で 止まって、車が 出てこないか 見よう。",
  crossing_no_signal: "手を あげて、車が 止まってから わたろう。",
  turning_car: "車と 目を 合わせて、待ってから わたろう。",
  no_sidewalk: "道の はしを 1れつで 歩いて、車が きたら 止まろう。",
  narrow_sidewalk: "道の はしを ゆっくり 歩こう。",
  parked_car_shadow: "車の そばは ゆっくり 歩こう。",
  open_ditch: "あしもとを 見て、みぞから はなれて 歩こう。",
  construction: "止まって あんないを 見よう。まよったら おとなに きこう。",
  railway_crossing: "かならず 止まって、右と 左を 見てから わたろう。",
  falling_object: "上と よこを 見て、はなれて 歩こう。",
  flood_dip: "水たまりは よけて 歩こう。",
  other: "まわりを よく 見て、ゆっくり 歩こう。",
}

/**
 * kind -> 「どうして あぶない？」の答えになる短い理由(〜から)。
 * 3択の選択肢に並ぶので、長さをそろえ、ひらがな多めにする。
 * other は理由を問えない(分類できない)ので null = 質問しない。
 */
export const KID_REASON_BY_KIND: Readonly<Record<HunterDangerKind, string | null>> = {
  blind_corner: "角の むこうが 見えない から",
  popout_spot: "かげから 人が 飛び出す から",
  driveway: "車が 出たり はいったり する から",
  // 「来る」は辞書の「来: こ」で「こる」と読まれてしまうので ひらがなで書く
  crossing_no_signal: "信号が なくて 車が くる から",
  turning_car: "車が 曲がって くる から",
  no_sidewalk: "歩道が なくて 車の よこを 歩く から",
  narrow_sidewalk: "歩道が せまくて 車が 近い から",
  parked_car_shadow: "止まった 車で まわりが 見えない から",
  open_ditch: "みぞに 落ちたり ころんだり する から",
  flood_dip: "水が たまって すべる から",
  construction: "いつもの 道が とおれない から",
  railway_crossing: "でんしゃが きゅうに くる から",
  falling_object: "ものが たおれて 落ちて くる から",
  other: null,
}

/**
 * 理由の3択で、正解と並べるとどちらも正しく見えてしまう組(誤答に使わない)。
 * 角・物かげ・車のかげ・車の出入口 はどれも「見えない・出てくる」/ 信号のない横断・曲がる車・車の出入口 は
 * どれも「車が来る」/ 歩道のない道・せまい歩道・工事 はどれも「歩く所がせまい」。
 */
export const CONFUSABLE_KIND_GROUPS: ReadonlyArray<ReadonlyArray<HunterDangerKind>> = [
  ["blind_corner", "popout_spot", "parked_car_shadow", "driveway"],
  ["crossing_no_signal", "turning_car", "driveway"],
  ["no_sidewalk", "narrow_sidewalk", "construction"],
]

/** 同じ種類か、まぎらわしい組か(同じ場所に重なって出たときに 1 つへまとめる判断に使う)。 */
export function areSimilarKinds(a: HunterDangerKind, b: HunterDangerKind): boolean {
  return a === b || CONFUSABLE_KIND_GROUPS.some((group) => group.includes(a) && group.includes(b))
}

/** 種類の分からない安全の工夫の名前。 */
export const SAFE_POINT_LABEL = "あんぜんの くふう"

/** kind -> 歩行児童への事故リスクに基づく既定 severity。 */
export const SEVERITY_BY_KIND: Readonly<Record<HunterDangerKind, RiskSeverity>> = {
  blind_corner: "high",
  popout_spot: "high",
  crossing_no_signal: "high",
  turning_car: "high",
  railway_crossing: "high",
  driveway: "medium",
  parked_car_shadow: "medium",
  no_sidewalk: "medium",
  narrow_sidewalk: "medium",
  open_ditch: "medium",
  construction: "medium",
  falling_object: "medium",
  flood_dip: "low",
  other: "low",
}

/**
 * 警察庁の事故類型ラベル(例「出会い頭」「人対車両横断中」)を、
 * 写真内で優先的に同定すべき危険 kind へ対応づける。未知は null。
 * accidentLink の補完や、ガイドモードのクイズ選択に使う。
 */
const ACCIDENT_TYPE_TO_KIND: ReadonlyArray<readonly [string, HunterDangerKind]> = [
  ["出会い頭", "blind_corner"],
  ["出合い頭", "blind_corner"],
  ["横断中", "crossing_no_signal"],
  ["横断", "crossing_no_signal"],
  ["飛び出", "popout_spot"],
  ["とびだし", "popout_spot"],
  ["右折", "turning_car"],
  ["左折", "turning_car"],
  ["進路変更", "turning_car"],
  ["駐車車両", "parked_car_shadow"],
  ["追突", "parked_car_shadow"],
  ["転落", "falling_object"],
  ["工作物", "falling_object"],
]

export function accidentTypeToKind(raw: string | null | undefined): HunterDangerKind | null {
  if (!raw) return null
  const hit = ACCIDENT_TYPE_TO_KIND.find(([key]) => raw.includes(key))
  return hit ? hit[1] : null
}
