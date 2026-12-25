// =============================================
// きけんハンター 2回目の依頼「見直す」 (純粋・文字列のみ)
// 1 回目の候補を 1 つずつ、写真全体と拡大した画像で確かめさせる。
//  - 写っていない物・見通しや歩く所に関係ない物は落とす(的外れ・過剰な反応を防ぐ)
//  - 種類と位置のずれを直す
//  - 残したものにだけ、物の名前と、大人向けの根拠・現地で確かめることを書かせる
//    (子ども向けの文とクイズは AI に書かせず、kid-phrases.ts と quiz-bank.ts の確かめた言葉で作る)
// =============================================

import { KID_LABEL_BY_KIND } from "@/lib/hunter/kid-copy"
import { CROSSING_SIGNAL_GUIDE, kindGuideLines, SIGNAL_MAP_EXAMPLE } from "@/lib/hunter/kind-guide"
import { formatPoint, isPixels, reviewFocusSection, type HunterPromptCoords } from "@/lib/hunter/prompt-coords"
import { accidentHintBlock } from "@/lib/hunter/survey-prompt"
import type { HunterAccidentSummary, HunterDangerKind, HunterPoint, HunterScene } from "@/lib/hunter/types"
import type { ImageSize } from "@/lib/vision/image-size"

/** 見直してもらう候補。 */
export interface ReviewCandidate {
  readonly kind: HunterDangerKind
  /** 見せる画像(拡大があれば拡大した画像、無ければ写真全体)の中での見るべき点(0..1)。 */
  readonly focus: HunterPoint
  readonly evidence: string | null
  /** この候補を拡大した画像。拡大が無ければ null。 */
  readonly crop: { readonly number: number; readonly size: ImageSize; readonly photoFocus: HunterPoint } | null
}

export interface ReviewPromptInput {
  readonly candidates: readonly ReviewCandidate[]
  readonly scene: HunterScene | null
  readonly accident: HunterAccidentSummary
}

function candidateLines(input: ReviewPromptInput, coords: HunterPromptCoords): string {
  return input.candidates
    .map((c, i) => {
      const image = c.crop
        ? `${c.crop.number}枚目(拡大${typeof coords === "object" ? `・幅 ${c.crop.size.width} × 高さ ${c.crop.size.height} ピクセル` : ""})`
        : "1枚目"
      // 横断は初回の「信号なし」などの結論を伏せ、拡大範囲の外にある信号との対応を全景で見直す。
      const description = c.kind === "crossing_no_signal" || c.kind === "turning_car"
        ? "横断" + (c.crop ? ` / 1枚目の位置 ${formatPoint(c.crop.photoFocus, coords)}` : "")
        : `${c.kind}(${KID_LABEL_BY_KIND[c.kind]}) / 根拠「${c.evidence ?? "なし"}」`
      return `- 候補${i + 1}: ${description} / 見る画像: ${image} / focus のめやす ${formatPoint(c.focus, coords, c.crop?.size)}`
    })
    .join("\n")
}

function sceneLines(scene: HunterScene | null): string {
  if (!scene) return ""
  const sidewalk = { separated: "車道と分かれた歩道がある", narrow: "せまい歩道がある", none: "歩道が無い", unknown: "はっきりしない" }[scene.sidewalk]
  return `\n【1回目に読みとった道のようす(まちがいもありうる)】歩く所: ${sidewalk}\n`
}

const DROP_RULES = `keep を false にするのは、次のどれかが写真ではっきり分かるときだけ。
- 根拠の物が写っていない、または見まちがい(影・看板・家の一部など)
- 「見えない」と書いてあるのに、その先の道が写真で見えている
- 歩く子の見通し・歩く所・足もと・頭の上に関係しない(庭の中、ふつうの家の玄関や門、道の向こうがわの家の塀だけのことなど)
- ほかの候補と同じ場所の、同じ危険(よいほうだけを残す。同じ交差点でも入口と出口の横断歩道は重複にしない)
次は落とす理由にならない: 遠い・小さい / 横断歩道や大きな交差点ではない / 1つの地点ではなく、歩くあいだ気をつける区間である(歩道のない道など)。`

/**
 * Claude 用。Claude は正しい候補を落としすぎる(計測では、落とした 31 件のうち 20 件が正しかった)。
 * 落としてよい理由を絞り、実際に多かったまちがった理由を打ち消す。Gemini の文は変えない(こちらは計測できていない)。
 */
const CAREFUL_DROP_RULES = `keep を false にしてよいのは、次の4つのどれかが写真ではっきり分かるときだけ。
- 根拠の物が写っていない、または見まちがい(影・看板・家の一部など)
- 歩く子の通る所に関係しない(庭の中、閉まったふつうの家の玄関や門、道の向こうがわの家の塀だけのことなど)
- 「横断」の候補どうしが、同じ1本の横断歩道を指している(右と左、中央と端は同じ1本)。よいほうだけを残す。入口と出口の横断歩道は重複にしない
- ほかの候補と同じ1つの出入口を指していて、危険も同じ(よいほうだけを残す)
次は落とす理由にならない。
- いま車や人が写っていない(探しているのは「出てくるかもしれない所」。だれも写っていないのがふつう)
- 角の先の道が少し見えている(子どもの目の高さでは、へいや車にかくれて見えないことが多い)
- 角とその先の横断歩道のように、ちがう危険が近い・重なって見える(両方残す)
- 「横断」の候補に、しま模様の横断歩道が写っていない(横断歩道の無い道へ出る所・わたって進む所も「横断」)
- 遠い・小さい / 横断歩道や大きな交差点ではない / 1つの地点ではなく、歩くあいだ気をつける区間である(歩道のない道など)
迷ったら残して、confidence を 0.45〜0.55 にする。`

export function buildReviewPrompt(input: ReviewPromptInput, coords: HunterPromptCoords): string {
  const hasCrops = input.candidates.some((c) => c.crop !== null)
  return `あなたは小学校の通学路を点検する専門家です。別の点検員が、1枚目の写真から「1〜2年生の子が、止まる・よく見る・はなれるべき場所」の候補を挙げました。
候補を1つずつ確かめて、正しいものだけを残し、種類と位置のずれを直してください。

【候補】
${candidateLines(input, coords)}
${sceneLines(input.scene)}
【確かめ方】候補ごとに、${hasCrops ? "拡大した画像と1枚目の両方" : "1枚目"}を見て、写真で見えたことを check に40字以内で書いてから決める。
${CROSSING_SIGNAL_GUIDE}
横断の check は1枚目で signalMap と照合し、どの交差点の入口か出口か、どこから車が曲がってくるかを書く。拡大は路面の位置を確かめるために使う。

${isPixels(coords) ? CAREFUL_DROP_RULES : DROP_RULES}
わき道・路地・出入口の角も blind_corner として正しい。横断歩道がなくても、信号のない道へ出る・わたって進む所は crossing_no_signal として正しい。
残すものは、種類と位置を確かめて直す。
- 種類が合わなければ、下の一覧から正しいものに直す。
- focus を、下の決まりに合わせて置き直す(めやすは1回目の点で、ずれていることがある)。

【種類(kind)】
${kindGuideLines()}

${reviewFocusSection(coords, hasCrops)}

【書くこと(keep が true のものだけ)】
- thing: 原因の物の名前だけを、1年生に分かる短いことばで(12字以内・ひらがなとカタカナ)。例: たかい へい / いけがき / しろい くるま / シャッター。「〜のかげ」「〜のむこう」は付けない。blind_corner・popout_spot・parked_car_shadow・driveway・falling_object のときだけ書く。
- evidence: おうちの人向けに、写真で見えた事実を60字以内で(ふつうの漢字)。
- onSite: おうちの人向けに、写真だけでは分からず、実際の道で親子で確かめるとよいことを1つ、60字以内で(例: 登校の時間に車が何台通るか、子どもの目の高さで左の道がどこから見えるか)。

【そのほか】
- severity: 歩く子がけがをする重さで high / medium / low。
- confidence: 確かめたあとの確からしさ(0〜1)。0.45 より低いなら keep を false にする。
- accidentLink: 下の事故の傾向と、写真の状況が本当に合うときだけ事故の型を書く。合わなければ null。
${accidentHintBlock(input.accident)}
次の形の JSON だけを出力する(説明やコードフェンスは付けない)。候補の番号順に全部入れる。keep が false のものは id・check・keep だけでよい。数値は形の例。
{
  "signalMap": ${SIGNAL_MAP_EXAMPLE},
  "points": [
    {
      "id": 1,
      "check": "",
      "keep": true,
      "signalControlsCrossing": null,
      "kind": "blind_corner",
      "focus": ${formatPoint({ x: 0.42, y: 0.61 }, coords)},
      "severity": "high",
      "confidence": 0.8,
      "thing": "",
      "evidence": "",
      "onSite": "",
      "accidentLink": null
    },
    { "id": 2, "check": "", "keep": false }
  ]
}`
}
