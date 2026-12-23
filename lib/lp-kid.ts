// 紹介HP「うちの子は、どこまで見えている？」の学年ごとの目の高さ

import { ADULT_EYE_CM, CAR_WAIT_X, downOf, eyeLayout, eyeTransforms, sightLine, type EyeLayout } from "./lp-eye-level"

/** 目の高さは、身長からこの長さを引いた目安 */
const EYE_BELOW_TOP_CM = 11

/** 身長の全国平均(cm)。令和7年度 学校保健統計調査の、男子と女子の平均を足して2で割った値 */
const AVERAGE_HEIGHTS = [
  { key: "k", label: "年長", boys: 110.4, girls: 109.5 },
  { key: "1", label: "1年生", boys: 116.6, girls: 115.6 },
  { key: "2", label: "2年生", boys: 122.7, girls: 121.6 },
  { key: "3", label: "3年生", boys: 128.3, girls: 127.5 },
  { key: "4", label: "4年生", boys: 134.0, girls: 133.8 },
  { key: "5", label: "5年生", boys: 139.5, girls: 140.9 },
  { key: "6", label: "6年生", boys: 146.1, girls: 147.4 },
] as const

export type GradeKey = (typeof AVERAGE_HEIGHTS)[number]["key"] | "adult"

export interface Grade {
  key: GradeKey
  label: string
  /** 身長の全国平均。大人は使わない */
  height: number | null
  eye: number
}

export const GRADES: readonly Grade[] = [
  ...AVERAGE_HEIGHTS.map(({ key, label, boys, girls }) => {
    const height = Math.round((boys + girls) / 2)
    return { key, label, height, eye: height - EYE_BELOW_TOP_CM }
  }),
  { key: "adult", label: "大人", height: null, eye: ADULT_EYE_CM },
]

export const DEFAULT_GRADE: GradeKey = "1"

export const gradeOf = (key: GradeKey): Grade => {
  const grade = GRADES.find((item) => item.key === key)
  if (!grade) throw new Error(`学年がありません: ${key}`)
  return grade
}

export const isGradeKey = (value: unknown): value is GradeKey => GRADES.some((grade) => grade.key === value)

/** その学年の目の高さで、道・車・生け垣の写真を置く位置 */
export const gradeTransforms = (layout: EyeLayout, eye: number) =>
  eyeTransforms(layout, { crouch: 1, lean: 0, carX: CAR_WAIT_X, walk: 0 }, downOf(eye))

/** 車の屋根が生け垣の上に出ている高さ(道の写真の高さに対する割合)。マイナスは隠れている */
export function roofAboveHedge(layout: EyeLayout, eye: number): number {
  const { carRoof, hedgeTop } = sightLine(layout, 1, downOf(eye))
  return hedgeTop - carRoof
}

/** 屋根がこの割合より多く出ていれば「見えている」とみなす。それより少しだけのときは、葉のあいだにのぞく程度 */
const ROOF_VISIBLE = 0.03

export type Sight = "hidden" | "edge" | "roof" | "clear"

/** その学年の目に、生け垣の向こうの車がどう見えるか */
export function sightOf(eye: number): Sight {
  if (eye >= ADULT_EYE_CM) return "clear"
  const above = roofAboveHedge(eyeLayout(1600, 900), eye)
  if (above <= 0) return "hidden"
  return above > ROOF_VISIBLE ? "roof" : "edge"
}
