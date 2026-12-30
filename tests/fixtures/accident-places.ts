// 「町の交通事故が多い場所」のテスト用の小さなデータ(実際の件数ではない)

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export interface TestAccident {
  year?: number
  hour?: number
  pedestrian?: boolean
  bicycle?: boolean
  fatal?: boolean
  dark?: boolean
  rain?: boolean
  signal?: boolean
  intersection?: boolean
  dayOff?: boolean
}

/** scripts/accidents/places/build.py の record_bits と同じ並び */
export function encodeAccident({ year = 2020, hour = 12, pedestrian = false, bicycle = false, fatal = false, dark = false, rain = false, signal = false, intersection = false, dayOff = false }: TestAccident = {}): string {
  const flag = (value: boolean, shift: number) => (value ? 1 << shift : 0)
  const bits = ((year - 2019) << 18) | (hour << 13) | flag(pedestrian, 12) | flag(bicycle, 11) | flag(fatal, 10) | (1 << 8) | flag(dark, 7) | flag(rain, 5) | flag(signal, 4) | flag(intersection, 3) | flag(dayOff, 0)
  return letters(bits, 4)
}

const letters = (value: number, count: number) => Array.from({ length: count }, (_, index) => ALPHABET[(value >> (6 * (count - 1 - index))) & 63]).join('')

/** 1件だけの場所のファイル。scripts/accidents/places/build.py の singles_file と同じ並び */
export const singlesFile = (code: string, accidents: readonly (readonly [latitude: number, longitude: number, accident: TestAccident])[]) => {
  const south = Math.min(...accidents.map(([latitude]) => latitude), 9e6), west = Math.min(...accidents.map(([, longitude]) => longitude), 9e7)
  return { code, south, west, spots: accidents.map(([latitude, longitude, accident]) => letters(latitude - south, 3) + letters(longitude - west, 3) + encodeAccident(accident)).join('') }
}

/** [緯度, 経度, 種類, 国道, 市区町村, 町, 交差点, 目じるし, となり, 記録] */
export const placeRow = (latitude: number, longitude: number, kind: number, route: number, town: number, junction: number, accidents: readonly TestAccident[]) =>
  [latitude, longitude, kind, route, 0, town, junction, 0, [], accidents.map(encodeAccident).join('')]

export const accidentPlaceFile = (overrides: Record<string, unknown> = {}) => ({
  code: '08201', name: '水戸市', total: 5436, walk: 597, bike: 780, fatal: 49, highway: 30, unknown: 0,
  areas: [['08201', '水戸市']],
  towns: ['大工町2丁目', '酒門町', '見川町'],
  junctions: ['大工町', '酒門町'],
  places: [
    placeRow(3638076, 14045809, 1, 500, 0, 0, [{ hour: 7, bicycle: true }, { hour: 15, bicycle: true }, { hour: 22, dark: true, pedestrian: true, fatal: true }, { year: 2024, hour: 11 }]),
    placeRow(3634082, 14048151, 1, 60, 1, 1, [{ hour: 8, pedestrian: true, year: 2025 }, { hour: 13, pedestrian: true }, { hour: 17, year: 2023 }]),
    placeRow(3635561, 14041837, 0, 0, 2, -1, [{ hour: 10 }, { hour: 12 }]),
  ],
  ...overrides,
})
