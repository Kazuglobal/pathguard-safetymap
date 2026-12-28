import 'server-only'

import type { SchoolRouteNewsItem } from '@/lib/school-route-news'
import { ACCIDENT_PREFECTURES } from './prefectures'

// 地図を掲載する条件は記事ページとサイトマップで共有する。
export function newsMapRegion({ category, location }: Pick<SchoolRouteNewsItem, 'category' | 'location'>) {
  if (category !== 'accident' && category !== 'infrastructure') return undefined
  return ACCIDENT_PREFECTURES.find(({ name }) => name === location.prefecture)
}

export type MagazineMapTopic = 'all' | 'speed' | 'walk' | 'bike' | 'afternoon'

// 記事の分類には防犯の話題もあるため、地図で調べられるテーマの記事を選ぶ。
const articles = new Map<string, MagazineMapTopic>([
  ['school-route-safety-statistics', 'all'],
  ['winter-snow-ice-school-route', 'all'],
  ['zone30plus-331-districts', 'speed'],
  ['30kmh-road-identification', 'speed'],
  ['30kmh-speed-limit-enforced', 'speed'],
  ['crosswalk-pedestrian-priority-5years', 'walk'],
  ['kyousoku-child-walking-rules', 'walk'],
  ['pedestrian-deaths-age5-9-sep2026', 'walk'],
  ['first-grader-may-peak', 'walk'],
  ['bicycle-commute-accident-ranking-2025', 'bike'],
  ['bicycle-safety-education-guideline', 'bike'],
  ['bicycle-helmet-rate-r8', 'bike'],
  ['autumn-campaign-bicycle-rules', 'bike'],
  ['elementary-injury-afternoon-hours', 'afternoon'],
])

export function magazineMapTopic(slug: string) {
  return articles.get(slug)
}
