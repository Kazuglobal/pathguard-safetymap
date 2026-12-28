import { explorerPath } from '@/lib/accidents/explorer-url'
import { ACCIDENT_PLACES_META, DEFAULT_FILTERS, type PlaceFilters } from '@/lib/accidents/places'

const { firstYear, lastYear } = ACCIDENT_PLACES_META

// 記事の分類には防犯の話題もあるため、地図で調べられるテーマの記事を選ぶ。
const topics = {
  all: { label: '身近な交差点や道路', filters: {} },
  walk: { label: '歩行者が関わった事故', filters: { participant: 'pedestrian' } },
  bike: { label: '自転車が関わった事故', filters: { participant: 'bicycle' } },
  afternoon: { label: '平日14〜16時台の事故', filters: { time: 'afternoon' } },
} satisfies Record<string, { label: string; filters: Partial<PlaceFilters> }>

const articles = new Map<string, keyof typeof topics>([
  ['school-route-safety-statistics', 'all'],
  ['winter-snow-ice-school-route', 'all'],
  ['zone30plus-331-districts', 'all'],
  ['30kmh-road-identification', 'all'],
  ['crosswalk-pedestrian-priority-5years', 'walk'],
  ['kyousoku-child-walking-rules', 'walk'],
  ['pedestrian-deaths-age5-9-sep2026', 'walk'],
  ['first-grader-may-peak', 'walk'],
  ['bicycle-commute-accident-ranking-2025', 'bike'],
  ['bicycle-safety-education-guideline', 'bike'],
  ['bicycle-helmet-rate-r8', 'bike'],
  ['elementary-injury-afternoon-hours', 'afternoon'],
])

export function MagazineAccidentMap({ slug }: { slug: string }) {
  const key = articles.get(slug)
  if (!key) return null
  const { label, filters } = topics[key]
  const href = explorerPath({
    area: { prefecture: '', municipality: '' },
    filters: { ...DEFAULT_FILTERS, ...filters },
    placeId: '',
  })

  return (
    <aside aria-label="地図で調べる" className="mb-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-6 text-gray-800">
      {/* 移動元の記事の canonical が地図に残らないよう、文書ごと移動する。 */}
      <a href={href} className="inline-flex min-h-11 items-center text-base font-bold text-emerald-800 underline underline-offset-4">
        {label}を交通事故マップで調べる
      </a>
      <p>市区町村や学校名で検索できます。地図の対象は、警察庁が公表した{firstYear}〜{lastYear}年の全年齢の人身事故です。</p>
    </aside>
  )
}
