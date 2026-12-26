// 紹介HP(/lp)の体験「6歳の目で見る通学路」の文言。機能・登録・料金の文言は lib/lp-content.ts と lib/product-facts.ts のまま使う。
// 見出しの配列は、折り返してよい所で区切る(狭い画面で言葉の途中で折れないようにする)

import { BRAND } from "./brand"
import type { EyeStep } from "./lp-eye-level"
import { GRADES, type Grade, type Sight } from "./lp-kid"
import { LP_SUPPORT } from "./lp-support"
import { TOWN_YEARS } from "./lp-town"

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
  next: "うちの子の高さで見る",
  again: "はじめから",
  skip: "体験をとばして、できることを見る",
} as const

/** 学年ごとの目の高さ。身長は 2026-12-23 に、令和7年度の全国の表(宮城県・茨城県が公開した表の全国の欄)で確認 */
export const LP_KID = {
  title: ["うちの子は、", "どこまで見えている？"],
  body: "柱のしるしは、学年ごとの目の高さです。押すと、その高さで同じ交差点を見られます。",
  pillar: "学年を選ぶ",
  sights: {
    hidden: "見えるのは、生け垣だけ。向こうにいる赤い車には、気づけません。",
    edge: "葉のあいだに、赤い屋根がほんの少し。ほとんど気づけません。",
    roof: "赤い屋根が見えます。それでも、走っていると見のがします。",
    clear: "赤い車が、はっきり見えます。だから大人は、この角のこわさに気づきにくいのです。",
  } satisfies Record<Sight, string>,
  ghost: "車は、ここにいます",
  cta: "うちの通学路でさがす(無料)",
  source: "身長は文部科学省「令和7年度 学校保健統計調査」の全国平均(男子と女子の平均)。目の高さは身長から11cmを引いた目安で、大人は150cmとしています。生け垣は高さ約1.2mの見本です。",
} as const

export const gradeTitle = (grade: Grade): readonly string[] => [`${grade.label}の目は、`, `約${grade.eye}cm。`]

export const LP_TOWN = {
  title: ["うちの町は、", "何時が多い？"],
  body: "歩いている人や自転車の事故が起きた時刻を、町ごとに数えました。太陽を左右に動かすと、その時間の件数と、今日の空の明るさが分かります。",
  travelers: [
    { key: "walk", label: "歩いているとき", subject: "歩いている人の事故" },
    { key: "bike", label: "自転車のとき", subject: "自転車の事故" },
  ],
  hint: "太陽を動かす",
  /** 前に、開く場所の名前がつく */
  map: "の事故マップを見る",
  mapNational: "事故マップで、町を調べる",
  mapNote: "登録しなくても見られます",
  signup: "通学路を登録して、道ごとに見る(無料)",
  news: `${BRAND.news}で見る`,
  source: `警察庁の交通事故統計情報(${TOWN_YEARS.first}〜${TOWN_YEARS.last}年)を加工してPathGuardian作成。歩いている人・自転車がかかわった人身事故の件数で、大人も含みます(公開された年齢の区分は0〜24歳からなので、子どもだけの件数は分かりません)。空の明るさと日の出・日の入りは、選んだ都道府県の県庁所在地(選ぶ前は東京)の、今日の計算値です。`,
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
    { key: "dusk", label: "夕方", title: "目立つのは、車のライトだけ。", body: "車の人からも、子どもは見えにくくなります。どのくらい手前で気づいてもらえるかは、服の色で変わります。" },
    { key: "rain", label: "雨", title: "かさを傾けると、前が消える。", body: "かさは、まっすぐ。前が見える高さで持って、角では一度立ち止まる。雨の音で、車の音も聞こえにくくなります。" },
  ],
  umbrella: { tilt: "かさを前に傾ける", straight: "まっすぐ持つ" },
  /** 2026-12-23 に、山梨県警察・広島県警察のページで確認(どちらも同じ数字) */
  clothes: {
    label: "服の色を選ぶ",
    options: [
      { key: "dark", label: "暗い服", meters: 26, over: false },
      { key: "light", label: "明るい服", meters: 38, over: false },
      { key: "reflective", label: "反射材", meters: 57, over: true },
    ],
    /** 時速60kmの車が、乾いた道で止まるまでの距離 */
    stopping: 44,
    late: "時速60kmの車は、見つけてからでは止まれません。",
    inTime: "時速60kmの車でも、手前で止まれる距離です。",
    source: { label: "山梨県警察「反射材を利用しましょう」", href: "https://www.pref.yamanashi.jp/police/pk_kikaku/hanshazai.html" },
    note: "夜間、車のライトが下向きのときの目安。止まるまでの距離は、乾いた道を時速60kmで走る車の場合です。",
  },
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

/** 登録なしで使える本物の画面(/lp の中で iframe で動かす)。行き先は components/lp/six/try-app.tsx が決める */
export const LP_TRY = {
  title: ["登録する前に、", "さわってみる。"],
  body: "このスマホの中は、絵ではなく本物のアプリです。登録しなくても、このまま動かせます。",
  apps: [
    {
      key: "adventure",
      label: "ルペとぼうけん",
      lead: "見えない角の向こうを、予想する。",
      body: "9つの通学路の場面で、次に起きそうなことを考えるゲームです。お子さんといっしょに、1つ目の角からどうぞ。",
      alt: "通学路の角を親子で予想するゲーム「ルペとぼうけん」の、実際の最初の画面",
    },
    {
      key: "accidents",
      label: "事故マップ",
      lead: "事故の多い場所を、町ごとに。",
      body: "警察庁のデータから、歩いている人や自転車の事故が多い交差点と道路を調べられます。「うちの町」で選んだ町で開きます(選んでいないときは東京都千代田区)。",
      alt: "東京都千代田区で、歩行者の事故が多い場所を番号つきの丸で示した、実際の事故マップの画面",
    },
    {
      key: "news",
      label: "安全ニュース",
      lead: "今日、家族で何を話すか。",
      body: "全国の通学路の事故・防犯・制度のニュースを、家で話すひとことを添えて読めます。",
      alt: "通学路の安全ニュースの、実際の画面",
    },
  ],
  play: "ここで動かす",
  stop: "止める",
  loading: "読み込んでいます",
  back: "紹介ページにもどる",
  open: "大きな画面でひらく",
  qr: "スマホでひらく",
} as const

export type TryAppKey = (typeof LP_TRY.apps)[number]["key"]

/** 使う人ごとの、できること。説明の文は lib/product-facts.ts の tourLine から読む。画面はすべて実際のアプリ */
export const LP_PEOPLE = {
  title: ["使う人は、", "ひとりじゃない。"],
  newest: "新しい記事",
  groups: [
    {
      key: "family",
      label: "見送る人",
      line: "朝の3分で、今日の話を決める。",
      kind: "phone",
      features: ["danger-map", "alerts", "news"],
      images: [
        { src: "/images/lp/mocks/v3/phone-news.webp", alt: "地域のアラートと安全ニュースが並ぶ、実際の画面" },
        { src: "/images/lp/mocks/v3/phone-map.webp", alt: "東京駅のまわりの危険マップに、報告のピンと事故の多い地点が出ている実際の画面" },
      ],
    },
    {
      key: "kids",
      label: "歩く子ども",
      line: "見つけるのは、自分の目。",
      kind: "phone",
      features: ["hunter", "quiz", "what-if"],
      images: [
        { src: "/images/lp/mocks/v3/phone-hunter-explore.webp", alt: "きけんハンターで、通学路の写真の中から危険をさがす実際の画面" },
        { src: "/images/lp/mocks/v3/phone-hunter-result.webp", alt: "きけんハンターの結果。見つけた危険と、おうちの人と話すことが出ている実際の画面" },
      ],
    },
    {
      key: "school",
      label: "学校・PTA",
      line: "点検の日の、話し合いに。",
      kind: "browser",
      features: ["heatmap", "hazard", "report-pdf"],
      images: [{ src: "/images/lp/mocks/v3/desktop-hotspots.webp", alt: "東京駅のまわりの事故多発地点を、件数の数字つきの丸で表示した実際の画面" }],
    },
    {
      key: "town",
      label: "地域の見守り",
      line: "気づいた人が、地図にのこす。",
      kind: "phone",
      features: ["report", "ar", "alerts"],
      images: [
        { src: "/images/lp/mocks/v3/phone-report-wizard.webp", alt: "気づいた危険を3ステップで報告する、実際の画面" },
        { src: "/images/lp/mocks/v3/phone-ar.webp", alt: "カメラの映像に、近くであった事故の場所を重ねた実際の画面(景色は見本の写真)" },
      ],
    },
  ],
} as const

export const LP_APP = {
  title: ["うちの通学路の", "「見えない」を、", "先に知る。"],
  lead: "GPSの見守りは、いま、どこにいるかを教えてくれます。PathGuardianが教えるのは、この先の、どこが危ないか。見送る前に、いっしょに確かめられます。",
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

/** 体験で選んだ学年と町を1枚にまとめるカード(components/lp/six/promise-card.tsx) */
export const LP_CARD = {
  name: "うちの約束カード",
  title: ["今日の体験を、", "1枚にのこす。"],
  body: "選んだ学年と町に合わせて、約束カードを作りました。冷蔵庫に貼っても、家族に送っても。",
  promises: ["角で、止まる", "顔だけ出して、のぞく", "右、左、もう一度右"],
  source: `警察庁の事故データ(${TOWN_YEARS.first}〜${TOWN_YEARS.last}年・大人も含む)を加工`,
  footer: "6歳の目で、通学路を見る",
  share: "家族に送る",
  save: "画像を保存",
  saved: "画像を保存しました。見つからないときは、カードを長押しして保存してください。",
  failed: "うまくいきませんでした。もう一度お試しください。",
  message: "うちの約束カードを作りました。",
} as const

/** 体験のすぐ下に出す、始める前に気になること */
export const LP_FACTS = ["すべての機能が無料", "インストール不要", "日本全国で使える"] as const

export const LP_AWARD_TITLE = ["LINEスクール特別賞を、", "いただきました。"] as const
export const LP_AWARD_LINK = "表彰式の写真と、受賞の内容を見る"

export const LP_CLOSING = {
  title: ["「いってらっしゃい」と", "「おかえり」のあいだを、", "見えるように。"],
  tryFirst: "登録しないで、さわってみる",
  shareLead: "ほかの家族にも、この道を見てもらう",
  line: "LINEで送る",
  copy: "リンクをコピー",
  copied: "コピーしました",
  shareText: "6歳の目の高さで、通学路を見る。大人には見えていた車が、消えます。",
} as const

/** 明朝の書体(app/lp/fonts)で出す文字。書体には使う文字だけを入れているので、増やしたら scripts/lp/subset-mincho.py で作り直す */
export const LP_MINCHO_TEXTS: readonly string[] = [
  ...Object.values(LP_EYE).flatMap((scene) => scene.title),
  ...LP_KID.title,
  ...GRADES.flatMap(gradeTitle),
  ...LP_TOWN.title,
  ...LP_VIEW.title,
  "左右 約度",
  "上下 約度",
  ...LP_DAYLIGHT.title,
  ...LP_DAYLIGHT.scenes.map((scene) => scene.title),
  ...LP_DISASTER.title,
  ...LP_DISASTER.kinds.map((kind) => kind.title),
  ...LP_LENS.title,
  ...LP_APP.title,
  LP_APP.allTitle,
  ...LP_TRY.title,
  ...LP_TRY.apps.map((app) => app.lead),
  ...LP_PEOPLE.title,
  ...LP_PEOPLE.groups.map((group) => group.line),
  LP_CARD.name,
  ...LP_CARD.title,
  ...LP_CARD.promises,
  ...LP_AWARD_TITLE,
  ...LP_CLOSING.title,
  ...LP_SUPPORT.title,
  "準備は2つ。あとは毎朝3分。",
  "子どもが使うものだから、慎重に作っています。",
  "よくあるご質問",
  "約1分でわかる の機能",
  "0123456789",
]
