// 紹介HPの最初の体験「6歳の目で、この道を見る」の位置の計算。
// 道(向かいの家なみ)・車・生け垣の写真を重ね、目の高さが下がるほど近い物が大きくせり上がるようにする。
// 動画(public/videos/lp/six)の最初と最後のコマは、この計算と同じ位置で作ってある。数字を変えたら動画も作り直す。

export type EyeStep = "adult" | "child" | "going" | "walk" | "stop" | "seen"
export type EyeOrientation = "wide" | "tall"

export interface EyePose {
  /** しゃがんだ割合(0=大人の目の高さ、1=6歳の目の高さ) */
  crouch: number
  /** 角からのぞいた割合 */
  lean: number
  /** 車の左端(道の写真の幅に対する割合) */
  carX: number
  /** 前へ進んだ割合 */
  walk: number
}

export interface EyeLayout {
  orientation: EyeOrientation
  /** 道の写真の大きさ */
  width: number
  height: number
  offsetX: number
  offsetY: number
}

const ROAD = { width: 1536, height: 1024 } as const
const CAR = { width: 900, height: 475 } as const
/** 端が見えないように、道の写真を枠より少し大きくする */
const OVERSCAN = 1.1

export const CAR_WIDTH_RATIO = 0.235
export const HEDGE_WIDTH_RATIO = 0.86
/** 初回の静止画と操作中の写真で共有する、大人の視点での位置(道の幅・高さに対する割合) */
export const ADULT_VIEW = { ground: 0.568, hedgeRight: 0.6, hedgeTop: 0.52 } as const
export const SHADOW_WIDTH_RATIO = CAR_WIDTH_RATIO * 1.08
export const SHADOW_HEIGHT_RATIO = 0.03
/** 車が画面の外から来る位置・生け垣のかげで止まる位置・飛び出して止まる位置 */
export const CAR_START_X = -0.34
export const CAR_WAIT_X = 0.345
export const CAR_OUT_X = 0.655

/** 目の高さの目安(cm) */
export const ADULT_EYE_CM = 150
export const CHILD_EYE_CM = 105

export const clamp01 = (value: number): number => Math.max(0, Math.min(1, value))
export const smooth = (value: number): number => value * value * (3 - 2 * value)
/** 目の高さ(cm)が下がった割合。大人=0、6歳=1。6歳より低い目では1を超える */
export const downOf = (eyeCm: number): number => (ADULT_EYE_CM - eyeCm) / (ADULT_EYE_CM - CHILD_EYE_CM)
export const eyeHeightCm = (crouch: number): number =>
  Math.round(ADULT_EYE_CM - (ADULT_EYE_CM - CHILD_EYE_CM) * smooth(clamp01(crouch)))

/** 動画(16:9 / 9:16)を枠いっぱいに広げたときと、写真の重なりがそろう大きさを出す */
export function eyeLayout(stageWidth: number, stageHeight: number): EyeLayout {
  const tall = stageWidth < stageHeight
  const aspect = tall ? 9 / 16 : 16 / 9
  const frameWidth = Math.max(stageWidth, stageHeight * aspect)
  const frameHeight = frameWidth / aspect
  const scale = Math.max(frameWidth / ROAD.width, frameHeight / ROAD.height) * OVERSCAN
  const width = ROAD.width * scale
  const height = ROAD.height * scale
  const inFrameX = Math.max(frameWidth - width, Math.min(0, frameWidth / 2 - width * (tall ? 0.485 : 0.5)))
  return {
    orientation: tall ? "tall" : "wide",
    width,
    height,
    offsetX: inFrameX + (stageWidth - frameWidth) / 2,
    offsetY: -(height - frameHeight) * (tall ? 0.3 : 0.42) + (stageHeight - frameHeight) / 2,
  }
}

const translate = (x: number, y: number) => `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`

/** それぞれの写真の transform。down を渡すと、しゃがんだ割合の代わりに使う(学年ごとの目の高さ) */
export function eyeTransforms(layout: EyeLayout, pose: EyePose, down = smooth(clamp01(pose.crouch))) {
  const { width: w, height: h } = layout
  const lean = smooth(clamp01(pose.lean))
  const walk = smooth(clamp01(pose.walk))
  const tall = layout.orientation === "tall"
  const zoom = 1 + pose.walk * 0.05
  // 縦の画面では、飛び出した車・のぞいた先の車が入るように、視線を横へ動かす
  const panX = -walk * (tall ? 0.27 : 0.04) * w + (tall ? lean * 0.1 * w : 0)
  const carX = (pose.carX - lean * 0.05) * w
  const ground = (ADULT_VIEW.ground - down * 0.055) * h
  const carHeight = (w * CAR_WIDTH_RATIO * CAR.height) / CAR.width
  return {
    scene: `translate(${(layout.offsetX + panX - ((zoom - 1) * w) / 2).toFixed(2)}px, ${(layout.offsetY - ((zoom - 1) * h) / 2).toFixed(2)}px) scale(${zoom.toFixed(4)})`,
    road: translate(-lean * w * 0.035, -down * h * 0.045),
    car: translate(carX, ground - carHeight),
    shadow: translate(carX - w * CAR_WIDTH_RATIO * 0.04, ground - h * 0.0185),
    hedge: translate((ADULT_VIEW.hedgeRight - HEDGE_WIDTH_RATIO - lean * 0.5) * w, (ADULT_VIEW.hedgeTop - down * 0.265) * h),
  }
}

/** 車の屋根と生け垣の上の高さ(道の写真の高さに対する割合。小さいほど上)。大人には見え、6歳には隠れることをテストで確かめる */
export function sightLine(layout: EyeLayout, crouch: number, down = smooth(clamp01(crouch))) {
  const carHeight = (layout.width * CAR_WIDTH_RATIO * CAR.height) / CAR.width / layout.height
  return { carRoof: ADULT_VIEW.ground - down * 0.055 - carHeight, hedgeTop: ADULT_VIEW.hedgeTop - down * 0.265 }
}
