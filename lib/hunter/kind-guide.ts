// =============================================
// きけんハンター 危険の種類の見分け方 (純粋・文字列のみ)
// AI への依頼(さがす・見直す)の両方が、同じ定義を使うための単一の真実。
// 種類は文部科学省の点検の観点(歩車道の区別・路側帯・見通し・右左折・横断箇所)と、
// 子どもの歩行中の事故で多い型(飛び出し・横断)に合わせている。
//  - when: 出してよい条件 / box: 枠で囲む所と focus を置く所 / not: まちがえやすい例
// =============================================

import { KID_DANGER_KINDS, type HunterDangerKind } from "@/lib/hunter/kid-copy"

export interface KindGuide {
  readonly when: string
  readonly box: string
  readonly not?: string
}

export const SIGNAL_MAP_EXAMPLE = `[{"entryCrossing": "", "stopLine": "", "crossStreet": "", "exitCrossing": "", "light": ""}]`

export const CROSSING_SIGNAL_GUIDE = `【最初に1枚目の全景を下から上にたどる】signalMap は交差点ごとに1件、手前から順に書く。見えない項目は空欄。単独の横断歩道も1件。
- entryCrossing: まず画面の下にいちばん近い横断歩道の位置。stopLine: しま模様の直前にある白い横線1本(停止線)の位置。
- crossStreet: そのすぐ先を左右に横切る道。exitCrossing: その道を挟んで向こう側の横断歩道。手前の横断歩道と奥の横断歩道の間が左右に開けた交差点内なら、同じ交差点の入口と出口として必ず1件にまとめる。
- light: 交わる道の左右の角の上まで探し、車用・歩行者用の信号の位置と点灯色を書く。止まれの標識や停止線だけは信号に数えない。
【各横断の signalControlsCrossing】
- この横断を通る車が従う信号も含む。歩行者用信号が見えなくてもよい。対岸に車用信号がある同じ交差点なら入口と出口は両方 true。
- T字路の例: 停止線の直後に横断歩道、そのすぐ先を車が左右に走り、その道の角の上に赤や青の灯器がこちらから見える。この場合も車はこの停止線で信号に従うので入口は true。斜め上にある灯器は背景の建物や壁と重なって遠く見えることがある。
- 手前の脇道→道が続く区間→別の交差点に信号、なら2件に分ける。奥の信号は手前には使わない。別の交差点と判断したら間にある道を crossStreet に明記。画面上の距離だけで区別しない。信号のない横断は false、対応が分からなければ null。
  true の横断は crossing_no_signal ではなく turning_car にする。null の場合も、左右の道から曲がる車の通り道が横断歩道の端と重なることを路面の形から確認できれば、信号の有無を断定せず turning_car 1件にする。
【横断の数え方】同じ横断歩道の中央と端を2種類に分けない。entryCrossing と exitCrossing は別の場所。両方あれば手前と奥の2件を残す。`

export const KIND_GUIDE: Readonly<Record<HunterDangerKind, KindGuide>> = {
  blind_corner: {
    when: "へい・生けがき・建物・しげみの はしで、その先の道(曲がった先・交わる道)が見えない角",
    box: "へいや建物が切れる はしと、そのすぐ先の道の口だけ(長い面や手前の柱は入れない)。focus は、かくれた道から車や人があらわれる点",
    not: "先の道が見えている へい・建物",
  },
  popout_spot: {
    when: "物かげ・すき間・門・公園の出口などから、人や自転車が急に出てきそうな所",
    box: "出てくる口・すき間。focus は人があらわれる点",
    not: "車が出てくる所(driveway)・ふつうの家の玄関や門・道の向こうがわの家の塀",
  },
  driveway: {
    when: "車庫・駐車場・空き地・店などの出入口で、歩く所を車が横切る所。シャッターが閉まっていても出入口",
    box: "歩く所と交わる出入口の口。focus は車の先が出てくる点",
    not: "人が通る門や玄関(車が出入りできる広さが無い所)",
  },
  crossing_no_signal: {
    when: "信号の無い横断歩道、または信号の無い道へ出る・わたって進む所(脇道もふくむ)",
    box: "実際にわたる路面。focus はわたる所のまんなか",
    not: "信号がその横断を制御している所(turning_car)",
  },
  turning_car: {
    when: "交差点で、右左折する車の通り道と、子どもがわたる所が重なる所(信号があっても同じ)",
    box: "重なる路面(横断歩道と、車が曲がってくる側)。focus は車とぶつかりそうな点",
  },
  no_sidewalk: {
    when: "歩道が無く、車と同じ路面のはしを歩く区間(白線だけの路側帯もふくむ)",
    box: "子どもが歩く道のはしの1区間(道のまんなかではない)。focus は、数歩先の道のはしの路面",
  },
  narrow_sidewalk: {
    when: "歩道はあるが、せまい・電柱や物でふさがれて、車道へはみ出しそうな所",
    box: "いちばんせまい所。focus はそのまんなか",
    not: "じゅうぶん広い歩道",
  },
  parked_car_shadow: {
    when: "停まっている車が、その先や車道を見えなくしている所",
    box: "その車の、先が見えない側のはし。focus は、そのかげから人や車があらわれる点",
    not: "何もかくしていない駐車中の車・走っている車・信号や交差点で止まっている車",
  },
  open_ditch: {
    when: "ふたの無い側溝・用水路・大きな穴や段差で、落ちる・つまずく所",
    box: "みぞ・段差そのもの。focus はその上",
    not: "細かいひび割れ・ふたのある側溝・ふつうの縁石",
  },
  flood_dip: {
    when: "水たまり・ぬれてすべる路面・水がたまるくぼみが、実際に写っている所",
    box: "水のある路面のうち、歩く所にかかる部分。focus は水の上",
    not: "かわいた平らな道",
  },
  construction: {
    when: "工事・通行止め・障害物で、いつもの歩く所が通れない・せまい所",
    box: "通れなくしている物。focus は歩く所がふさがる点",
  },
  railway_crossing: {
    when: "ふみきり",
    box: "線路をわたる所。focus は止まる位置の先の線路",
  },
  falling_object: {
    when: "かたむいた塀・大きなひびの入った高い塀・落ちそうな看板や雪など、くずれそうだと見て分かる物",
    box: "その物。focus はくずれそうな所",
    not: "ふつうの電線・電柱・きれいな塀や屋根",
  },
  other: {
    when: "上のどれでもないが、子どもが止まって確かめるべき、はっきりした状況",
    box: "原因が写っている所。focus はその上",
  },
}

/** 依頼文に入れる種類の一覧(1 種類 1 行)。省略時は全部。 */
export function kindGuideLines(kinds: readonly HunterDangerKind[] = KID_DANGER_KINDS): string {
  return kinds
    .map((kind) => {
      const g = KIND_GUIDE[kind]
      return `- ${kind}: ${g.when}。囲む所: ${g.box}。${g.not ? `ちがうもの: ${g.not}。` : ""}`
    })
    .join("\n")
}
