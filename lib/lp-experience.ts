// 紹介HP(/lp)の体験「6歳の目で見る通学路」の文言。機能・登録・料金の文言は lib/lp-content.ts と lib/product-facts.ts のまま使う。
// 見出しの配列は、折り返してよい所で区切る(狭い画面で言葉の途中で折れないようにする)

import type { EyeStep } from "./lp-eye-level"

export interface EyeScene {
  title: readonly string[]
  body: string
}

export const LP_EYE: Record<Exclude<EyeStep, "going">, EyeScene> = {
  adult: { title: ["6歳の目で、", "この道を見る。"], body: "いつもの通学路です。生け垣の向こうに、赤い車が見えていますね。" },
  child: { title: ["車が、消えた。"], body: "本当は、同じ場所にいます。6歳の高さからは、生け垣しか見えません。この角を、どう進みますか。" },
  walk: { title: ["すぐそこに、", "いた。"], body: "運転している人からも、生け垣のかげにいる子どもは見えていません。" },
  stop: { title: ["止まったら、", "のぞく。"], body: "体は出さずに、顔だけ。生け垣のはしから、そっと。" },
  seen: { title: ["見えた。"], body: "角で止まる。顔だけ出す。右、左、もう一度右。これだけで、6歳の目でも車に気づけます。" },
}

export const LP_EYE_ACTIONS = {
  crouch: { label: "押したまま、しゃがむ", hint: "子どもの目の高さまで下ります" },
  peek: { label: "押したまま、のぞく", hint: "生け垣のはしから顔を出します" },
  keepHolding: "そのまま、押しつづけてください",
  walk: "このまま進む",
  stop: "角で止まる",
  back: "もどって、角で止まる",
  next: "6歳の見え方を、もっと知る",
  again: "はじめから",
  skip: "体験をとばして、できることを見る",
} as const

/** 角度の出典: 横浜市「交通安全における子どもの特徴」(2026-12-22 に確認) */
export const LP_VIEW = {
  title: ["見えている広さも、", "こんなに違う。"],
  body: "6歳の視野は、大人よりずっとせまいといわれます。横から来る車は、近くにいても目に入りません。",
  adult: { label: "大人", horizontal: 150, vertical: 120, note: "大人なら、左の車に気づけます。" },
  child: { label: "6歳", horizontal: 90, vertical: 70, note: "6歳の目には、左の車が入っていません。だから、首を動かして見る練習を。" },
  source: {
    label: "横浜市「交通安全における子どもの特徴」",
    href: "https://www.city.yokohama.lg.jp/kurashi/machizukuri-kankyo/kotsu/anzen/kotsuanzen/kodomonotokucho.html",
    note: "枠は角度の割合を示した目安です",
  },
} as const

export const LP_DAYLIGHT = {
  title: ["朝と、帰り道は、", "違う道になる。"],
  scenes: [
    { key: "morning", label: "朝", title: "白い線も、角の先も、はっきり見える。", body: "この景色を覚えてから、夕方と雨に切り替えてみてください。" },
    { key: "dusk", label: "夕方", title: "目立つのは、車のライトだけ。", body: "車の人からも、暗い色の服の子どもは見えにくくなります。明るい色の服と反射材を。暗くなる日は、早めに帰る約束も。" },
    { key: "rain", label: "雨", title: "かさを傾けると、前が消える。", body: "かさは、まっすぐ。前が見える高さで持って、角では一度立ち止まる。雨の音で、車の音も聞こえにくくなります。" },
  ],
  umbrella: { tilt: "かさを前に傾ける", straight: "まっすぐ持つ" },
} as const

export const LP_DISASTER = {
  title: ["同じ道が、", "一日で変わる。"],
  usual: "いつも",
  kinds: [
    { key: "quake", label: "地震", title: "塀から、離れて歩く。", body: "ゆれたら、塀や電柱のそばを離れて頭を守る。どの塀が古いか、休みの日に親子で見ておきましょう。" },
    { key: "storm", label: "台風", title: "見えない所は、通らない。", body: "水たまりの下は、深さも段差も分かりません。遠回りの道を、ひとつ決めておきましょう。" },
    { key: "flood", label: "浸水", title: "水が来る前に、動く。", body: "道のはしも、みぞも見えなくなります。学校と家、どちらに向かうかを先に話しておきましょう。" },
  ],
  note: "災害のあとの景色は、説明のための想像図です。実際の被害の予測ではありません。",
} as const

export const LP_LENS = {
  title: ["しゃがまなくても、", "気づけるように。"],
  body: "スマホを道にかざすと、近くで実際にあった事故や、地域の人がヒヤリとした場所が重なります。写真の上で動かしてみてください。",
  /** x・y は道の写真の中の位置(割合) */
  spots: [
    { x: 0.36, y: 0.5, kind: "accident", label: "角の事故", lines: ["出会い頭の事故", "この角の左"] },
    { x: 0.6, y: 0.56, kind: "report", label: "停止線", lines: ["ヒヤリハット報告", "止まらない車が多い"] },
    { x: 0.73, y: 0.4, kind: "report", label: "電柱のかげ", lines: ["ヒヤリハット報告", "電柱で見えにくい"] },
  ],
  note: "この景色と記録は体験用の見本です。アプリでは実際のデータを表示します。",
} as const

export const LP_APP = {
  title: ["うちの通学路の", "「見えない」を、", "先に知る。"],
  /** 大きく見せる3つ。説明の文は lib/product-facts.ts の機能から読む */
  highlights: [
    { key: "heatmap", title: "事故の多い角が、地図でわかる", image: "/images/lp/mocks/v3/desktop-hotspots.webp", alt: "東京駅のまわりの事故多発地点を、件数の数字つきの丸で表示した PathGuardian の実際の画面" },
    { key: "hunter", title: "写真で、危険さがし", image: "/images/lp/mocks/v3/phone-hunter-explore.webp", alt: "きけんハンターで、通学路の写真の中から危険をさがす PathGuardian の実際の画面" },
    { key: "news", title: "毎朝3分のニュース", image: "/images/lp/mocks/v3/phone-news.webp", alt: "通学路の安全ニュースの、PathGuardian の実際の画面" },
  ],
  allTitle: "の機能を、ぜんぶ見る",
} as const

export const LP_TONIGHT = {
  lead: "今夜、ひとつだけ聞いてみませんか。",
  questions: [
    "「通学路で、先が見えない角はどこ？」",
    "「止まっている車の横は、どう歩いてる？」",
    "「横断歩道で、車が止まらなかったことある？」",
    "「帰り道、ひとりになるのはどこから？」",
  ],
  next: "べつの質問を見る",
} as const

/** 明朝の書体(app/lp/fonts)で出す文字。書体には使う文字だけを入れているので、増やしたら scripts/lp/subset-mincho.py で作り直す */
export const LP_MINCHO_TEXTS: readonly string[] = [
  ...Object.values(LP_EYE).flatMap((scene) => scene.title),
  ...LP_VIEW.title,
  "左右 約度",
  "上下 約度",
  ...LP_DAYLIGHT.title,
  ...LP_DAYLIGHT.scenes.map((scene) => scene.title),
  ...LP_DISASTER.title,
  ...LP_DISASTER.kinds.map((kind) => kind.title),
  ...LP_LENS.title,
  ...LP_APP.title,
  ...LP_APP.highlights.map((item) => item.title),
  LP_APP.allTitle,
  LP_TONIGHT.lead,
  ...LP_TONIGHT.questions,
  "準備は2つ。あとは毎朝3分。",
  "子どもが使うものだから、慎重に作っています。",
  "よくあるご質問",
  "約1分でわかる の機能",
  "0123456789",
]
