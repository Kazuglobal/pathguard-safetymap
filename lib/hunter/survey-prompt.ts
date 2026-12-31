// =============================================
// きけんハンター 1回目の依頼「さがす」 (純粋・文字列のみ)
// 探すものを 2 つの担当に分け、同時に頼む(1 回で全部を探させると、1 つ見つけて満足しやすい)。
//  - hidden: かくれている所・出てくる所(角・物かげ・車の出入口・停まった車・くずれそうな物)
//  - path:   歩く所・わたる所・路面(歩道・横断・曲がる車・みぞ・水・工事・ふみきり)
// どちらも、先に見えたことを書き出させてから候補を挙げさせる。
// ここでは見落とさないことを優先し、的外れは 2 回目の「見直す」(review-prompt.ts)で落とす。
// 子ども向けの文は書かせない(kid-phrases.ts が確かめた言葉で作る)。
// =============================================

import { accidentTypeToKind, KID_LABEL_BY_KIND, type HunterDangerKind } from "@/lib/hunter/kid-copy"
import { CROSSING_SIGNAL_GUIDE, kindGuideLines, SIGNAL_MAP_EXAMPLE } from "@/lib/hunter/kind-guide"
import { boxKey, coordExample, coordSection, type HunterPromptCoords } from "@/lib/hunter/prompt-coords"
import type { HunterAccidentSummary } from "@/lib/hunter/types"

export const SURVEY_THEMES = ["hidden", "path"] as const
export type SurveyTheme = (typeof SURVEY_THEMES)[number]
/** 解析 1 回で AI を呼ぶ回数(さがす担当の数 + 見直す 1 回)。再試行と切り替えの分は含まない。 */
export const AI_CALLS_PER_ANALYSIS = SURVEY_THEMES.length + 1

/** 担当ごとの種類。other 以外は、どちらか片方だけが受け持つ。 */
export const SURVEY_KINDS: Readonly<Record<SurveyTheme, readonly HunterDangerKind[]>> = {
  hidden: ["blind_corner", "popout_spot", "driveway", "parked_car_shadow", "falling_object", "other"],
  path: [
    "crossing_no_signal", "turning_car", "no_sidewalk", "narrow_sidewalk",
    "open_ditch", "flood_dip", "construction", "railway_crossing", "other",
  ],
}

/** 1 人の担当に挙げさせる候補の上限。 */
const MAX_POINTS_PER_THEME = 4
/** 2 人分を合わせて見直しに回す候補の上限(見直しで減るので、表示の上限より多くする)。 */
export const MAX_SURVEY_POINTS = 6

interface ThemeText {
  readonly task: string
  /** 先に書き出させること。 */
  readonly observe: string
  readonly order: string
  readonly sceneExample: string
}

const THEME_TEXT: Readonly<Record<SurveyTheme, ThemeText>> = {
  hidden: {
    task: "あなたの担当は「かくれている所・出てくる所」です。先が見えない角、人や車が出てくる口、くずれそうな物をさがしてください(歩道や横断歩道は別の点検員が見ます)。",
    observe: `- standing: 撮った人が立っている所(歩道 / 道のはし / 車の中 など)
- hidden: 「何が、どこを見えなくしているか」を写っているだけ全部(へい・生けがき・建物・しげみ・停まった車のはし。どちらがわの、どのあたりかも書く)
- carPaths: 車が歩く所へ出入りする口を写っているだけ全部(車庫・駐車場・空き地・店。シャッターが閉まっていても書く)`,
    order: `① 左がわを、手前から奥へ
② 右がわを、手前から奥へ
③ 正面と遠く(小さく見えても、これから行く先の角や出入口。道の向こうがわの家の門や玄関は挙げない)
④ 頭の上と、道ぞいの塀・看板`,
    sceneExample: `{ "standing": "", "hidden": [""], "carPaths": [""] }`,
  },
  path: {
    task: "あなたの担当は「歩く所・わたる所・路面」です。子どもが歩いて進む道すじをたどり、車と近くなる所、わたる所、足もとがあぶない所をさがしてください(角や物かげは別の点検員が見ます)。",
    observe: `- standing: 撮った人が立っている所(歩道 / 道のはし / 車の中 など)
- sidewalk: separated=縁石や柵で車道と分かれた歩道がある / narrow=歩道はあるがせまい / none=歩道が無い(白線だけも none) / unknown
- signal: 写真のどこかに車用か歩行者用の信号機が写っていれば true
- carPaths: 子どもが進む先で、車が横切る・曲がってくる所を写っているだけ全部(目の前を左右に走る道、交差点、横断歩道)
- detail: 大人向けに、道の形・歩く所・見通し・車の速さが出やすそうかを、写真で分かる事実だけで80字以内`,
    order: `① 足もとから先へ、自分が歩く所。歩道はあるか、とぎれないか、せまくならないか
② 目の前を横切る道へ出る所(横断歩道や停止線が無くても)
③ 交差点と横断歩道: signalMap の入口と出口、曲がってくる車。信号のない横断も探す
④ 遠くに見える横断歩道・交差点(小さく見えても、これから行く先)
⑤ 路面: 水たまり、ふたの無いみぞ、工事、ふみきり`,
    sceneExample: `{ "signalMap": ${SIGNAL_MAP_EXAMPLE}, "standing": "", "sidewalk": "unknown", "signal": false, "carPaths": [""], "detail": "" }`,
  },
}

/** 近くの事故の傾向。探す順番のヒントで、写真に無い危険を作る理由にはしない。 */
export function accidentHintBlock(accident: HunterAccidentSummary, kinds?: readonly HunterDangerKind[]): string {
  if (!accident.hasData) return ""
  const types = (accident.topAccidentTypes?.length ? accident.topAccidentTypes : [accident.topAccidentType]).filter(Boolean).slice(0, 3)
  const kind = accidentTypeToKind(accident.topAccidentType)
  const first = kind && (!kinds || kinds.includes(kind)) ? `まず「${KID_LABEL_BY_KIND[kind]}(${kind})」に当たる所が写真に無いかを見る。` : ""
  return `
【この場所の近くの事故(さがす順番のヒント)】
多い事故: ${types.length > 0 ? types.join("、") : "不明"} / 合計 ${accident.totalAccidents}件(子ども関係 ${accident.childInvolved}件)${accident.peakTimeSlot ? ` / 多い時間帯: ${accident.peakTimeSlot}` : ""}
${first}ヒントに合う所が写真に写っていなければ、何も足さない。
`
}

export function buildSurveyPrompt(theme: SurveyTheme, accident: HunterAccidentSummary, coords: HunterPromptCoords): string {
  const box = boxKey(coords)
  const text = THEME_TEXT[theme]
  const kinds = SURVEY_KINDS[theme]
  const safePoints =
    theme === "path"
      ? `
- safePoints: 安全の工夫を最大3つ。safeKind(guardrail / sidewalk / curve_mirror / traffic_signal / crosswalk / street_light / other)、focus(その工夫の上)、${box}。`
      : ""
  const crossingGuide = theme === "path" ? `\n${CROSSING_SIGNAL_GUIDE}\n` : ""
  return `あなたは小学校の通学路を点検する専門家です。写真を撮った場所に立つ1〜2年生の子が、ここから先へ歩いていきます。
その子が「止まる・よく見る・はなれる」べき場所を、この写真から見落とさずに見つけ、位置を正確に示してください。
${text.task}
このあと別の確認で1つずつ見直すので、ここでは見落とさないことを優先します。ただし、写真に写っていない物は書きません。

${crossingGuide}【1. 先に、見えたことを書き出す(scene)】
${text.observe}

【2. 次の順番で写真を見て、候補を挙げる(dangerPoints・最大${MAX_POINTS_PER_THEME})】
${text.order}
scene に書き出した所は、見まちがいでないかぎり、1つずつ候補にする。本当に無ければ空の配列でよい。

【候補にしてよいのは、3つ全部に当てはまる所】
- 原因になる物・道の形が、この写真に写っている
- 歩く子の見通しをさえぎる、車の通り道と交わる、または足もと・頭の上があぶない
- 「ここで止まって〇〇を見る」のような行動が言える
物が写っているだけでは候補にしない(ふつうに停まっている車、走っている車、歩く人、自転車、電柱、電線、看板、標識、草)。
同じ場所の同じ危険は1つにまとめる。はなれた別の場所なら、同じ種類でも分けて出す。${theme === "path" ? "交差点の手前と奥に横断歩道があるなら、必ず手前の横断歩道から書く。" : ""}
モザイクは顔や番号をかくしたもので、危険の原因ではない。

【種類(kind)】
${kindGuideLines(kinds)}

${coordSection(coords)}

【そのほかの項目】
- evidence: 「何が・どこを・どうするか」を、写真で見える事実だけで40字以内。種類と位置は evidence を書いたあとに決める。
- confidence: 0.8以上=原因も状況もはっきり見える / 0.6〜0.8=一部かくれている・遠い / 0.45〜0.6=見えるが小さい。0.45 より低いものは出さない。
- severity: 歩く子がけがをする重さで high / medium / low。${safePoints}
- imageUsable: 暗すぎる・ぼけている・道の写真でないときは false にして、ほかは空にする。
${accidentHintBlock(accident, kinds)}
次の形の JSON だけを出力する(説明やコードフェンスは付けない)。数値は形の例で、この写真の答えではない。
{
  "imageUsable": true,
  "scene": ${text.sceneExample},
  "dangerPoints": [
    {
      "evidence": "",${theme === "path" ? '\n      "signalControlsCrossing": null,' : ""}
      "kind": "${kinds[0]}",
      ${coordExample(coords)},
      "severity": "high",
      "confidence": 0.8
    }
  ]${theme === "path" ? `,\n  "safePoints": []` : ""}
}`
}
