// =============================================
// きけんハンター プロンプトの「位置の書き方」 (純粋・文字列のみ)
// AI ごとに得意な座標の形がちがうので、プロンプトの該当部分だけを差し替える。
//  - "box2d": Gemini が学習で慣れた box_2d [ymin,xmin,ymax,xmax] / focus [y,x](0〜1000)
//  - "region": 旧形式 {x,y,w,h}(0〜1)。切り戻し用。
//  - { pixels }: Claude。ピクセル座標 box [x1,y1,x2,y2] / focus [x,y] がいちばん正確
//    (公式: 0〜1000 などの正規化座標は苦手)。画像の大きさをプロンプトに書く。
// 受け取り側: ai-schema.ts が3つとも正規化座標へ直す(pixels は validateHunterResponse の pixelSize)。
// =============================================

import type { HunterCoordFormat } from "@/lib/hunter/ai-request-schema"
import type { ImageSize } from "@/lib/vision/image-size"

export type HunterPromptCoords = HunterCoordFormat | { readonly pixels: ImageSize }

/** Claude への依頼か(ピクセル座標で頼むのは Claude だけ)。 */
export function isPixels(coords: HunterPromptCoords): coords is { readonly pixels: ImageSize } {
  return typeof coords === "object" && coords !== null
}

/** focus の置き方。採点は focus のまわりの小さい当たり枠で行うので、focus の正確さが要。 */
const FOCUS_RULES = `focus は、子どもが「ここ！」と指でさす1点。ゲームでは focus のまわりの小さい範囲だけが当たりになる。
- かくれている所では「車や人があらわれる点」に置く(へいが切れる所、出入口の口、停まった車のはし)。わたる所では、わたる路面の上に置く。道のはしを歩く所では、道のまんなかではなく、はしの路面に置く。
- へいの面のまんなか・手前の柱・屋根・空には置かない。`

/** 位置の書き方。先に focus を決めさせ、そのまわりだけを枠で囲ませる(長いへいや道の全体を囲まないように)。 */
export function coordSection(coords: HunterPromptCoords): string {
  if (coords === "region") {
    return `【region(bbox)の正確さ】
- x,y はその危険「状況」が実際に写っている場所の左上、w,h はその範囲(画像左上が0,0、右下が1,1の正規化座標)。`
  }
  const boxRules = (box: string) => `- 次に ${box} で、focus と、その原因が分かる範囲だけを囲む。長いへいや道は focus の近くだけにする(たて・よこ とも画像の1〜4割がめやす)。focus は必ず ${box} の内側。
- 安全の工夫(safePoints)は、focus をその工夫そのものの上に置き、${box} で工夫を囲む。`
  if (isPixels(coords)) {
    const { width, height } = coords.pixels
    return `【focus(見るべき1点)と box(枠)】
この画像は 幅 ${width} ピクセル × 高さ ${height} ピクセル。左上が (0, 0)、右へ x、下へ y が増える。位置はピクセル座標の整数で書く。
- 先に focus [x, y] を決める。${FOCUS_RULES}
- box は [x1, y1, x2, y2](左上の角と右下の角)。
${boxRules("box")}`
  }
  return `【focus(見るべき1点)と box_2d(枠)】
位置は、画像の左上を0、右下を1000とした 0〜1000 の整数で書く。
- 先に focus [y, x] を決める。${FOCUS_RULES}
- box_2d は [ymin, xmin, ymax, xmax]。
${boxRules("box_2d")}`
}

/** JSON の例の位置の部分(例の場所は どの形式でも同じ: focus x0.42,y0.61 / 左上 x0.40,y0.52 / 幅0.18,高さ0.20)。 */
export function coordExample(coords: HunterPromptCoords): string {
  if (coords === "region") return `"region": { "x": 0.40, "y": 0.52, "w": 0.18, "h": 0.20 }`
  if (isPixels(coords)) {
    const { width: w, height: h } = coords.pixels
    const px = (v: number, size: number) => Math.round(v * size)
    return `"focus": [${px(0.42, w)}, ${px(0.61, h)}],
      "box": [${px(0.4, w)}, ${px(0.52, h)}, ${px(0.58, w)}, ${px(0.72, h)}]`
  }
  return `"focus": [610, 420],
      "box_2d": [520, 400, 720, 580]`
}

/**
 * 見直し(2 回目)の focus の書き方。拡大した画像がある候補は、その拡大画像の中の位置で書かせる
 * (細かい所は切り出した画像で答えさせ、こちらで写真全体の位置へ直すのがいちばん正確)。
 */
export function reviewFocusSection(coords: HunterPromptCoords, hasCrops: boolean): string {
  const pixels = isPixels(coords)
  const unit = pixels
    ? `[x, y] を、その画像のピクセル座標の整数で(左上が 0, 0。画像の大きさは候補の行に書いてある)`
    : `[y, x] を、その画像の左上を0、右下を1000とした 0〜1000 の整数で`
  const where = hasCrops
    ? "拡大した画像がある候補は、1枚目ではなく、その拡大した画像の中の位置で書く。拡大が無い候補は1枚目の位置で書く"
    : "1枚目の位置で書く"
  return `【focus(見るべき1点)】
- ${unit}書く。${where}。
- ${FOCUS_RULES}`
}

/** 0..1 の点を、その AI に見せる座標の書き方にする。size は点が載っている画像の大きさ(省略時は写真全体)。 */
export function formatPoint(p: { readonly x: number; readonly y: number }, coords: HunterPromptCoords, size?: ImageSize): string {
  if (isPixels(coords)) {
    const { width, height } = size ?? coords.pixels
    return JSON.stringify([Math.round(p.x * width), Math.round(p.y * height)])
  }
  return JSON.stringify([Math.round(p.y * 1000), Math.round(p.x * 1000)])
}

/** 枠の項目名(safePoints の説明で使う)。 */
export function boxKey(coords: HunterPromptCoords): string {
  if (coords === "region") return "region"
  return isPixels(coords) ? "box" : "box_2d"
}

/** focus を出させる形式か(旧 region は focus なし)。 */
export function hasFocus(coords: HunterPromptCoords): boolean {
  return coords !== "region"
}
