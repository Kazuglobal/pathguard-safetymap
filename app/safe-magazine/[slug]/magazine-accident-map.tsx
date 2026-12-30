import { magazineMapTopic, type MagazineMapTopic } from '@/lib/accidents/editorial-maps'
import { explorerPath } from '@/lib/accidents/explorer-url'
import { ACCIDENT_PLACES_META, DEFAULT_FILTERS, type PlaceFilters } from '@/lib/accidents/places'

const { firstYear, lastYear } = ACCIDENT_PLACES_META

const topics = {
  all: { label: '身近な交差点や道路', filters: {} },
  speed: { label: '身近な道路で起きた事故', filters: {} },
  walk: { label: '歩行者が関わった事故', filters: { participant: 'pedestrian' } },
  bike: { label: '自転車が関わった事故', filters: { participant: 'bicycle' } },
  afternoon: { label: '平日14〜16時台の事故', filters: { time: 'afternoon' } },
} satisfies Record<MagazineMapTopic, { label: string; filters: Partial<PlaceFilters> }>

export function MagazineAccidentMap({ slug }: { slug: string }) {
  const key = magazineMapTopic(slug)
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
      {key === 'speed' && <p>この地図に道路ごとの制限速度は表示されません。</p>}
    </aside>
  )
}
