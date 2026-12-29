import Image from 'next/image'

import { ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { firstYear, lastYear, bands } from '@/lib/data/weekday-grid.json'
import { countText } from '@/lib/lp-town'
import { ACCIDENT_MAP_UPDATED, MAP_FIGURES, OPERATOR_SCHEMA, absoluteUrl } from '@/lib/seo'

const total = bands.reduce((sum, band) => sum + band.accidents, 0)
const cellCount = bands.reduce((sum, band) => sum + band.cells, 0)
const highest = bands[bands.length - 1]
const gridCsv = `/data/lp/weekday-grid-${firstYear}-${lastYear}.csv`
const format = (n: number) => n.toLocaleString('ja-JP')
const url = absoluteUrl('/accidents#weekday-distribution')
const name = '平日朝と午後の交通事故の分布'
const description = `${firstYear}〜${lastYear}年の平日7〜8時台と14〜16時台に起きた全国の人身事故${countText(total)}を、約5km四方の区画ごとに集計しました。土日祝、高速道路・自動車専用道、位置が分からない事故を除きます。`

export const gridDataset = {
  '@type': 'Dataset', '@id': url, url, name, description, inLanguage: 'ja-JP',
  creator: OPERATOR_SCHEMA, dateModified: ACCIDENT_MAP_UPDATED, citation: ACCIDENT_SOURCE,
  image: absoluteUrl(MAP_FIGURES['/accidents'].url), isAccessibleForFree: true,
  temporalCoverage: `${firstYear}-01-01/${lastYear}-12-31`,
  spatialCoverage: { '@type': 'Place', name: '日本' },
  variableMeasured: ['平日7〜8時台の人身事故件数', '平日14〜16時台の人身事故件数'],
  distribution: { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: absoluteUrl(gridCsv) },
}

export function WeekdayDistribution() {
  const { url: src, ...image } = MAP_FIGURES['/accidents']
  return (
    <figure id="weekday-distribution" className="mt-4 grid scroll-mt-8 gap-5 rounded-2xl border border-ink-faint bg-white p-3 sm:p-5 md:grid-cols-2 md:items-center lg:gap-9">
      <a href={src} className="block overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4">
        <Image src={src} {...image} unoptimized className="h-auto w-full" />
        <span className="sr-only">分布図を原寸で開く</span>
      </a>
      <figcaption className="min-w-0">
        <h3 className="text-lg font-bold leading-7">{name}</h3>
        <p className="mt-2 text-sm leading-6">
          {description}
        </p>
        <table className="mt-4 w-full text-right text-sm tabular-nums">
          <caption className="sr-only">区画ごとの事故件数に対応する色、区画数、事故件数の合計</caption>
          <thead>
            <tr className="border-b border-ink-soft">
              <th scope="col" className="py-2 text-left">1区画の件数</th>
              <th scope="col">区画数</th>
              <th scope="col">事故件数</th>
            </tr>
          </thead>
          <tbody>
            {bands.map(({ min, color, cells, accidents }, i) => (
              <tr key={min} className="border-b border-ink-faint">
                <th scope="row" className="py-2 text-left font-normal">
                  <span aria-hidden="true" className="mr-1.5 inline-block size-3 rounded-sm border border-black/20" style={{ backgroundColor: color }} />
                  {format(min)}{bands[i + 1] ? `〜${format(bands[i + 1].min - 1)}` : '以上'}
                </th>
                <td>{format(cells)}</td>
                <td>{format(accidents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm leading-6 text-ink-soft">
          事故が記録された{format(cellCount)}区画のうち、{format(highest.min)}件以上の{format(highest.cells)}区画に全体の{(highest.accidents / total * 100).toFixed(1)}%が集中しています。通学以外も含む全年齢の件数で、交通量あたりの危険度は分かりません。
        </p>
        <p className="mt-2 text-sm leading-6 text-ink-soft">
          <a href={ACCIDENT_SOURCE} className="underline underline-offset-4">警察庁の交通事故統計情報</a>をPathGuardianが加工。緯度0.05度、経度0.0625度で区切り、南端と西端を含めています。0件の区画は色を付けず、CSVからも除いています。
        </p>
        <div className="mt-1 flex flex-wrap gap-x-5 text-sm font-bold text-forest-strong">
          <a href={src} className="inline-flex min-h-11 items-center underline underline-offset-4">分布図を拡大</a>
          <a href={gridCsv} download className="inline-flex min-h-11 items-center underline underline-offset-4">区画別の件数（CSV）</a>
        </div>
      </figcaption>
    </figure>
  )
}
