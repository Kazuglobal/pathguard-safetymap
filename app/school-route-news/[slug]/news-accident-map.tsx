import 'server-only'

import { parseAreaIndex } from '@/lib/accidents/areas'
import { newsMapRegion } from '@/lib/accidents/editorial-maps'
import { explorerPath } from '@/lib/accidents/explorer-url'
import { ACCIDENT_PLACES_META, DEFAULT_FILTERS } from '@/lib/accidents/places'
import { sourceForArea } from '@/lib/accidents/school-route-sources'
import { weekdayAreaCode, weekdayAreaId } from '@/lib/accidents/weekday-area'
import { countText } from '@/lib/lp-town'
import type { SchoolRouteNewsItem } from '@/lib/school-route-news'
import areas from '@/public/data/accidents/areas.json'

const { firstYear, lastYear } = ACCIDENT_PLACES_META
const { cities, towns } = parseAreaIndex(areas)
const municipalities = [...cities, ...towns]
const link = 'inline-flex min-h-11 items-center font-bold text-emerald-800 underline underline-offset-4'

/** 見出しや本文から場所を推量せず、記事の地域と一致する市区町村全体だけを開く。 */
export function NewsAccidentMap({ category, location }: Pick<SchoolRouteNewsItem, 'category' | 'location'>) {
  const region = newsMapRegion({ category, location })
  if (!region) return null

  // 地図の地域一覧では郡名を省いている。確認した表記だけを対応付ける。
  const city = region.code === '43' && location.city === '上益城郡御船町' ? '御船町' : location.city
  const matches = municipalities.filter(({ name, code }) => name === city && code.startsWith(region.code))
  const town = matches.length === 1 ? matches[0] : null
  // 記事から地図・統計へ移るときは文書を読み直し、記事の canonical を残さない。
  if (!town) {
    return (
      <div className="mb-5">
        <a className={link} href={region.path}>
          {region.name}の交通事故統計を時間帯・市区町村別に見る
        </a>
      </div>
    )
  }

  const source = sourceForArea(region.code, town)
  const statsName = weekdayAreaCode(town.code) === '22130' ? '浜松市全体' : town.name
  const href = explorerPath({
    area: { prefecture: region.code, municipality: town.code },
    filters: DEFAULT_FILTERS,
    placeId: '',
  })
  return (
    <aside aria-label="地域の交通事故統計" className="mb-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-6 text-gray-800">
      <a className={`${link} text-base`} href={href}>
        {region.name}{town.name}の交通事故マップを開く
      </a>
      <p>
        警察庁の記録では、{firstYear}〜{lastYear}年に{town.name}全域で起きた人身事故は{countText(town.total)}です。
        全年齢が対象です。地図では高速道路などの事故を除いています。
      </p>
      <a className={link} href={region.path + '#' + weekdayAreaId(town.code)}>
        {statsName}の交通事故統計を見る（平日の朝・午後）
      </a>
      {source && (
        <p>
          <a className={link} href={source.url}>{source.name}の{source.label}</a>
        </p>
      )}
    </aside>
  )
}
