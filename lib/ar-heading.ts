import { DEFAULT_FOV } from "./ar-constants"

/** 画面上の「正面」は、背面カメラの光軸を水平面に投影した向き。 */
type OrientationSample = Pick<DeviceOrientationEvent, "alpha" | "beta" | "gamma" | "absolute" | "type"> & {
  webkitCompassHeading?: number
  webkitCompassAccuracy?: number
}

const RAD = Math.PI / 180
const normalize = (degrees: number) => (degrees % 360 + 360) % 360

export function hasCompassSource(event: OrientationSample): boolean {
  return event.webkitCompassHeading !== undefined || event.absolute || event.type === "deviceorientationabsolute"
}

export function getARCameraHeading(event: OrientationSample): number | null {
  const { alpha, beta, gamma, webkitCompassHeading, webkitCompassAccuracy } = event
  if (webkitCompassHeading !== undefined) {
    if (!Number.isFinite(webkitCompassHeading) || webkitCompassHeading < 0 || webkitCompassHeading > 360) return null
    // 負の精度は無効。誤差が既定の片側画角を超えると、正面と画角外を区別できない。
    if (webkitCompassAccuracy != null &&
        (!Number.isFinite(webkitCompassAccuracy) || webkitCompassAccuracy < 0 || webkitCompassAccuracy > DEFAULT_FOV / 2)) return null
    return normalize(webkitCompassHeading)
  }

  if (!hasCompassSource(event) || ![alpha, beta, gamma].every(Number.isFinite)) return null
  // W3C Device Orientation A.1。端末の -Z 軸なので画面回転角を二重に足さない。
  // https://www.w3.org/TR/orientation-event/#worked-example
  const a = alpha * RAD
  const sideways = Math.sin(gamma * RAD)
  const forward = Math.sin(beta * RAD) * Math.cos(gamma * RAD)
  // ほぼ真上・真下では水平成分が小さく、わずかな傾きで方位が反転する。
  if (Math.hypot(sideways, forward) < Math.sin(10 * RAD)) return null
  const east = -Math.cos(a) * sideways - Math.sin(a) * forward
  const north = -Math.sin(a) * sideways + Math.cos(a) * forward
  return normalize(Math.atan2(east, north) / RAD)
}

/** 小刻みな揺れは北をまたぐ最短の角度差でならす。大きく向き直ったときは即座に追従する。 */
export function smoothARHeading(previous: number | null, next: number): number {
  if (previous === null) return next
  const delta = ((next - previous + 540) % 360) - 180
  return Math.abs(delta) >= 10 ? next : normalize(previous + delta * 0.4)
}
