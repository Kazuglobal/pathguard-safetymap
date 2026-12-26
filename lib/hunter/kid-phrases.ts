// =============================================
// きけんハンター 子どもに伝える文の組み立て (純粋ロジック)
// AI の自由な文は使わない。言いまちがい(左右の取り違え・「道の はしを はなれて」のような逆の指示・
// ひらがなの打ちまちがい)が、そのまま子どもに届くため。
//  - 場所のことば(左がわ・おく など)は、見るべき点の座標から計算する
//  - 物の名前だけ AI の短いことばを使い、読めない字があれば決まった名前にする
//  - 文と行動は、確かめた言葉だけで作る(行動は kid-copy.ts の safeAction)
// 漢字は furigana 辞書でルビが付くものだけを使う。
// =============================================

import { splitFurigana } from "@/lib/hunter/furigana"
import type { HunterDangerKind } from "@/lib/hunter/kid-copy"
import type { HunterSafeKind } from "@/lib/hunter/safe-kinds"
import type { HunterPoint, HunterRegion } from "@/lib/hunter/types"

/** 左がわ・右がわ と言う範囲(写真の横幅に対する割合)。あいだは言わない。 */
const LEFT_EDGE = 0.38
const RIGHT_EDGE = 0.62
/** 小さく写っていて、写真の下のほうでなければ「おく」と言う。 */
const FAR_MAX_AREA = 0.03
const FAR_MAX_Y = 0.55

/** 見るべき点の場所を、子どものことばにする(例: 左がわ / おくの 右がわ / 前)。 */
export function placeWords(focus: HunterPoint, region: HunterRegion): string {
  const side = focus.x < LEFT_EDGE ? "左がわ" : focus.x > RIGHT_EDGE ? "右がわ" : null
  const far = region.w * region.h < FAR_MAX_AREA && focus.y < FAR_MAX_Y
  if (far) return side ? `おくの ${side}` : "おく"
  return side ?? "前"
}

const MAX_THING_LENGTH = 14
/** ひらがな・カタカナ・長音・空白・漢字だけ(英字・数字・記号は子どもの文に入れない)。 */
const THING_CHARS = /^[ぁ-んァ-ヶー\u3000 一-龯]+$/
const KANJI = /[一-龯]/
/** 文に組みこむと二重になることば(「へいの かげの かげから」など)で終わるものは使わない。 */
const THING_TAIL = /(かげ|むこう|うしろ|ところ|から|ので|が|を|に|で|(?<!たても|のりも)の)$/

/** AI が書いた物の名前を、そのまま使ってよいか確かめる。だめなら null。 */
export function safeThing(text: unknown): string | null {
  if (typeof text !== "string") return null
  const thing = text.trim().replace(/[\s\u3000]+/g, " ")
  if (thing.length === 0 || thing.length > MAX_THING_LENGTH) return null
  if (!THING_CHARS.test(thing) || THING_TAIL.test(thing)) return null
  // ルビの付かない漢字(1〜2 年生が読めない字)が残るものは使わない
  return splitFurigana(thing).some((token) => !token.r && KANJI.test(token.t)) ? null : thing
}

/** 物の名前が使えないときの、種類ごとの決まった名前。 */
const DEFAULT_THING: Readonly<Partial<Record<HunterDangerKind, string>>> = {
  blind_corner: "かべや たてもの",
  popout_spot: "もの",
  driveway: "車の 出入口",
  parked_car_shadow: "止まっている 車",
  falling_object: "もの",
}

const WHY_BY_KIND: Readonly<Record<HunterDangerKind, (place: string, thing: string) => string>> = {
  blind_corner: (place, thing) => `${place}の ${thing}で、むこうが 見えないよ。車や 人が 出てくるかも。`,
  popout_spot: (place, thing) => `${place}の ${thing}の かげから、人や 自転車が 飛び出してくるかも。`,
  driveway: (place, thing) => `${place}の ${thing}から、車が 出てくるかも。`,
  crossing_no_signal: (place) => `${place}の わたる ところには 信号が ないよ。車が 止まって くれないかも。`,
  turning_car: (place) => `${place}の わたる ところに 車が 曲がってくるかも。きみに 気づいて いないかも。`,
  // 「ここは」と言わない(手前には歩道がある写真で、道のようすの説明と食い違う)
  no_sidewalk: (place) => `${place}の 道は 歩道が ないよ。車が すぐ 近くを とおるよ。`,
  narrow_sidewalk: (place) => `${place}の 歩道は せまいよ。車道に 近くなるよ。`,
  parked_car_shadow: (place, thing) => `${place}の ${thing}の かげは 見えないよ。人や 車が 出てくるかも。`,
  open_ditch: (place) => `${place}に みぞや だんさが あるよ。ころんだり 落ちたり するかも。`,
  flood_dip: (place) => `${place}の 道に 水が あるよ。すべりやすいよ。`,
  // 「前は」は「むかしは」とも読めるので使わない
  construction: (place) => `${place}の 道は こうじで、いつもの ところを とおれないかも。`,
  railway_crossing: (place) => `${place}に ふみきりが あるよ。でんしゃは きゅうに 止まれないよ。`,
  falling_object: (place, thing) => `${place}の ${thing}が たおれたり 落ちたり するかも。`,
  other: (place) => `${place}の ほうを ちょっと 気をつけて みてね。`,
}

/** なぜ止まるのか(この写真の場所と物を入れた 1〜2 文)。 */
export function whyDangerous(kind: HunterDangerKind, focus: HunterPoint, region: HunterRegion, thing: unknown): string {
  return WHY_BY_KIND[kind](placeWords(focus, region), safeThing(thing) ?? DEFAULT_THING[kind] ?? "もの")
}

const WHY_GOOD_BY_KIND: Readonly<Record<HunterSafeKind, (place: string) => string>> = {
  guardrail: (place) => `${place}の さくが、車の 道と 歩く ところを わけて くれるよ。`,
  sidewalk: (place) => `${place}に 歩道が あるよ。車の 道と わかれて 歩けるね。`,
  curve_mirror: (place) => `${place}の ミラーに、見えない ところの 車が うつるよ。`,
  traffic_signal: (place) => `${place}の 信号が、止まる じゅんばんを おしえて くれるよ。`,
  crosswalk: (place) => `${place}の しましまで、わたる ところが 車に わかるよ。`,
  street_light: (place) => `${place}の あかりで、くらい ときも 見つけて もらえるよ。`,
  other: (place) => `${place}に あんぜんを まもる くふうが あるよ。`,
}

/** 安全の工夫が、どう役に立つか。「わたれば 安全」のような断定はしない。 */
export function whyGood(kind: HunterSafeKind, focus: HunterPoint, region: HunterRegion): string {
  return WHY_GOOD_BY_KIND[kind](placeWords(focus, region))
}
