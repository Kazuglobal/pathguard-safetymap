// The rendered camera is 1024 × 640. Regions use percentages of the image, never the viewport.
export type Region = readonly [number, number, number, number]
export type Stage = {
  id: number
  title: string
  skill: number
  find: string
  region: Region
  hint: string
  predict: readonly string[]
  // A second, equally defensible prediction can be accepted before the reveal.
  secondPrediction?: boolean
  options: readonly string[]
  review: string
}

export const skills = ["かくれた きけん", "くるまの うごき", "あるく みち"] as const
export const pins = ["ほし", "かみなり", "はっぱ"] as const
export const levels = ["れんしゅう", "おうよう", "もういっぽ"] as const
export const adventurePath = "/safety-quest/adventure"

// In the authoring data the first option is the key. The player sees a shuffled order.
export const stages: readonly Stage[] = [
  {
    id: 1,
    skill: 0,
    title: "かべの むこう",
    find: "ひだりの みちを かくしているのは どこ？",
    region: [0, 27, 29, 51],
    hint: "おはなの うしろを みてみよう。",
    predict: [
      "かべの むこうから じてんしゃが くるかも",
      "みえないから だれも こない",
      "じてんしゃなら いつも おとが きこえる",
    ],
    options: [
      "かどの てまえで とまって みぎと ひだりを たしかめる",
      "まえだけ みて すすむ",
      "いそいで かどを まがる",
    ],
    review: "かべの むこうに じてんしゃが いたね。あいてからも きみが みえにくいよ。",
  },
  {
    id: 2,
    skill: 0,
    title: "きいろい くるま",
    find: "みちの さきを かくす ものを タッチ！",
    region: [0, 14, 37, 76],
    hint: "ひだりの おおきな ものの さきは みえるかな？",
    predict: [
      "くるまの かげから ひとや じてんしゃが でるかも",
      "とまった くるまの さきには だれも いない",
      "おとが しなければ なにも こない",
    ],
    options: [
      "かげから とびださず、とまって まわりを みる",
      "くるまの すぐ まえを はしる",
      "おとだけ きいて すすむ",
    ],
    review: "とまった くるまが じてんしゃを かくしていたね。かべと おなじで むこうが みえにくいよ。",
  },
  {
    id: 3,
    skill: 0,
    secondPrediction: true,
    title: "こうえんの でぐち",
    find: "みぎの みちが みえにくいのは どこ？",
    region: [63, 25, 37, 64],
    hint: "まるい みどりの きの むこうに ちゅうもく！",
    predict: [
      "きの かげから だれか くるかも",
      "こんかいは だれも こないかも。まだ わからない",
      "みぎの みちは ぜんぶ みえている",
    ],
    options: [
      "でぐちの てまえで とまり、みぎと ひだりを みる",
      "ともだちに ついて とびだす",
      "ひだりだけ みて すすむ",
    ],
    review: "こんかいは だれも こなかったね。きの むこうは みえないから、まいかい たしかめよう。",
  },
  {
    id: 4,
    skill: 1,
    secondPrediction: true,
    title: "しましまの みち",
    find: "わたる まえに うごきを みたい くるまは どこ？",
    region: [10, 30, 29, 30],
    hint: "しましまの ひだりを みてみよう。",
    predict: [
      "くるまが とまらずに すすむかも",
      "この くるまが とまっても はんたいから くるかも",
      "しましまが あれば かならず とまる",
    ],
    options: [
      "とまって みぎひだりを みて、わたる あいずを して くるまが とまったか みる",
      "くるまより さきに はしって わたる",
      "じめんだけを みて わたる",
    ],
    review:
      "くるまが とまったか、ほかの くるまが こないか たしかめよう。わたる あいだも みぎと ひだりを みよう。",
  },
  {
    id: 5,
    skill: 1,
    secondPrediction: true,
    title: "まがる くるま",
    find: "むこうから くる くるまを みつけよう。",
    region: [47, 29, 24, 31],
    hint: "しましまの むこうに あかい ものが あるよ。",
    predict: [
      "まがって あるく みちと かさなるかも",
      "まっすぐ すすむかも。まだ わからない",
      "はなれているから ぜったいに こない",
    ],
    options: [
      "すぐに わたらず、まがる くるまと まわりを たしかめる",
      "くるまを みずに わたりはじめる",
      "ともだちだけを みて すすむ",
    ],
    review: "まがると くるまと きみの みちが かさなるね。くるまの うごきを よく みよう。",
  },
  {
    id: 6,
    skill: 1,
    secondPrediction: true,
    title: "ちゅうしゃじょうの いりぐち",
    find: "みぎから ちかづく くるまを タッチ！",
    region: [64, 30, 28, 31],
    hint: "オレンジの ぼうの むこうを みよう。",
    predict: [
      "くるまが こちらへ はいってくるかも",
      "ちゅうしゃじょうから でてくる くるまも いるかも",
      "まがる くるまは ひとを いつも みつける",
    ],
    options: [
      "てまえで とまり、でいりする くるまに きを つける",
      "ぼうの あいだを いそいで とおる",
      "あしもとだけ みて すすむ",
    ],
    review: "ちゅうしゃじょうには はいる くるまも でる くるまも いるよ。どちらも たしかめよう。",
  },
  {
    id: 7,
    skill: 2,
    secondPrediction: true,
    title: "ほそくなる ほどう",
    find: "とおれる はばが せまくなる ところは どこ？",
    region: [41, 36, 28, 41],
    hint: "かべの はしと しろい さくの あいだを みよう。",
    predict: [
      "ひとと すれちがう はばが たりないかも",
      "かべの かげから ひとが くるかも",
      "ほどうの はばは ずっと おなじだよ",
    ],
    options: [
      "せまい ところの まえで さきを みて、むりに とおらない",
      "よこに ひろがって すすむ",
      "さくの そとに でる",
    ],
    review: "うえから みると かべの よこだけ せまいね。ひとが きたら ひろい ところで まとう。",
  },
  {
    id: 8,
    skill: 2,
    title: "しろい さくの きれめ",
    find: "さくが とぎれている ところは どこ？",
    region: [59, 46, 33, 40],
    hint: "オレンジの コーンの あたりを みよう。",
    predict: [
      "さくが ない ところで くるまと ちかくなるかも",
      "みちは ぜんぶ さくで かこまれている",
      "コーンが あれば くるまは うごかない",
    ],
    options: [
      "くるまの みちに でずに まわりを みて あるく",
      "きれめから みちに でる",
      "さくが ある つもりで みぎに よる",
    ],
    review: "さくが ない ところが あったね。まわりの うごきを みながら ほどうを あるこう。",
  },
  {
    id: 9,
    skill: 2,
    secondPrediction: true,
    title: "こうじちゅうの みち",
    find: "あるく みちを おしえる しるしは どこ？",
    region: [24, 44, 36, 31],
    hint: "しろい やじるしを さがしてね。",
    predict: [
      "いつもの みちが とおれないかも",
      "やじるしの さきも せまく なっているかも",
      "きのう とおれたから きょうも おなじだよ",
    ],
    options: [
      "とまって あんないを みる。まよったら おとなに きく",
      "コーンを こえて すすむ",
      "くるまの みちを とおる",
    ],
    review: "いつもの みちが かわっていたね。やじるしと とおれる ところを あわせて たしかめよう。",
  },
]

export function movie(id: number, shot: "start" | "stop" | "above" | "walk" | "look") {
  const extension = shot === "walk" || shot === "look" ? "mp4" : "jpg"
  return `/videos/hunter/${id}-${shot}.${extension}`
}
