import { parsePrefectureHours } from '@/lib/lp-town'
import type { ACCIDENT_PREFECTURES } from '@/lib/accidents/prefectures'

// 呼び出し元では都道府県一覧から解決した地域だけを渡す。
export async function loadPrefecture(region: (typeof ACCIDENT_PREFECTURES)[number]) {
  const file = await import(`../../../public/data/lp/town-hours/${region.code}.json`)
  return parsePrefectureHours(region.code, file.default)
}
