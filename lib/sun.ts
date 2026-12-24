// 日の出・日の入りと太陽の高さ(NOAA の太陽位置の計算式)。日本では国立天文台の暦と1〜2分の差に収まる。

const RAD = Math.PI / 180
const JST_OFFSET_MINUTES = 540
/** 日の出・日の入りの天頂からの角度(太陽の大きさと空気の屈折を含む) */
const HORIZON_ZENITH = 90.833
const MS_PER_DAY = 86_400_000

export interface GeoPoint {
  latitude: number
  longitude: number
}

export interface SunTimes {
  /** 日本時間の0時からの分 */
  sunrise: number
  sunset: number
}

const sin = (degree: number) => Math.sin(degree * RAD)
const cos = (degree: number) => Math.cos(degree * RAD)
const tan = (degree: number) => Math.tan(degree * RAD)

/** 日本時間の、その日の正午のユリウス日 */
function julianDay(date: Date): number {
  const jst = new Date(date.getTime() + JST_OFFSET_MINUTES * 60_000)
  const midnight = Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate())
  return (midnight + (720 - JST_OFFSET_MINUTES) * 60_000) / MS_PER_DAY + 2440587.5
}

/** 太陽の赤緯(度)と、均時差(分) */
function solarPosition(julian: number) {
  const t = (julian - 2451545) / 36525
  const longitude = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360
  const anomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t)
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
  const center =
    sin(anomaly) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    sin(2 * anomaly) * (0.019993 - 0.000101 * t) +
    sin(3 * anomaly) * 0.000289
  const node = 125.04 - 1934.136 * t
  const apparent = longitude + center - 0.00569 - 0.00478 * sin(node)
  const tilt = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * cos(node)
  const y = tan(tilt / 2) ** 2
  const equation =
    y * sin(2 * longitude) -
    2 * eccentricity * sin(anomaly) +
    4 * eccentricity * y * sin(anomaly) * cos(2 * longitude) -
    0.5 * y * y * sin(4 * longitude) -
    1.25 * eccentricity * eccentricity * sin(2 * anomaly)
  return { declination: Math.asin(sin(tilt) * sin(apparent)) / RAD, equation: (4 * equation) / RAD }
}

const noonMinutes = (longitude: number, equation: number) => 720 - 4 * longitude - equation + JST_OFFSET_MINUTES

/** その日の日の出・日の入り(日本時間) */
export function sunTimes(date: Date, { latitude, longitude }: GeoPoint): SunTimes {
  const { declination, equation } = solarPosition(julianDay(date))
  const hourAngle = Math.acos(cos(HORIZON_ZENITH) / (cos(latitude) * cos(declination)) - tan(latitude) * tan(declination)) / RAD
  const noon = noonMinutes(longitude, equation)
  return { sunrise: noon - 4 * hourAngle, sunset: noon + 4 * hourAngle }
}

/** その日の minutes 分(日本時間の0時から)の太陽の高さ(度)。地平線の下はマイナス */
export function sunElevation(date: Date, minutes: number, { latitude, longitude }: GeoPoint): number {
  const { declination, equation } = solarPosition(julianDay(date))
  const hourAngle = (minutes - noonMinutes(longitude, equation)) / 4
  return Math.asin(sin(latitude) * sin(declination) + cos(latitude) * cos(declination) * cos(hourAngle)) / RAD
}

/** 分を「16:32」の形にする */
export function clockText(minutes: number): string {
  const rounded = Math.round(minutes)
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`
}
