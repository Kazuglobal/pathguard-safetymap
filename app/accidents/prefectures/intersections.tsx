import { explorerPath } from '@/lib/accidents/explorer-url'
import { ACCIDENT_PLACES_META, DEFAULT_FILTERS } from '@/lib/accidents/places'
import { ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { BRAND } from '@/lib/brand'
import data from '@/lib/data/accident-intersections.json'
import { TOWN_PREFECTURES } from '@/lib/lp-town'
import { statisticsTable } from './hourly-table'

const { firstYear, lastYear, radiusMeters, junctionNamesAt } = ACCIDENT_PLACES_META
const regions: Readonly<Record<string, typeof data.jp>> = data
const link = 'font-bold text-forest-strong underline underline-offset-4'
const osm = 'https://www.openstreetmap.org/copyright'
const estat = 'https://www.e-stat.go.jp/gis'
export const INTERSECTION_NAME_SOURCES = [osm, estat]

// scripts/accidents/places/intersections.ts で地図の「交差点だけ」と同じ条件から作る。
export function IntersectionTable({ code, name }: { code: string; name: string }) {
  const rows = regions[code]
  const example = rows[0]
  const prefectureName = (prefecture: string) => code === 'jp' ? TOWN_PREFECTURES.find(item => item.code === prefecture)?.name : ''
  return (
    <section id="intersections" aria-labelledby="intersections-title" className="my-8 scroll-mt-16">
      <h2 id="intersections-title" className="text-xl font-bold text-balance">{name}で人身事故が多かった交差点周辺</h2>
      <p className="mt-2">
        {firstYear}〜{lastYear}年に{example.title}（{prefectureName(example.prefecture)}{example.subtitle}）周辺で起きた人身事故は、全年齢で{example.all}件です。このうち、平日の朝は{example.morning}件、午後は{example.afternoon}件でした。
      </p>
      <p className="mt-2 text-sm">全日（土日祝を含む）の件数順に上位3地点を掲載しています。{rows.length > 3 && '3番目と同じ件数の地点も含めています。'}朝は平日7〜8時台、午後は平日14〜16時台です。単位は件です。場所を選ぶと交通事故マップで集計範囲を確認できます。</p>
      <noscript><p className="mt-2 text-sm">地図を操作するにはJavaScriptが必要です。</p></noscript>
      <table className={statisticsTable} aria-label={`${name}の交差点周辺の人身事故件数`}>
        <thead>
          <tr>
            <th scope="col">地図で見る</th>
            <th scope="col" className="w-[14%] sm:w-[17%]">全日</th>
            <th scope="col" className="w-[18%] sm:w-[17%]">平日朝</th>
            <th scope="col" className="w-[23%] sm:w-[17%]">平日午後</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ id, prefecture, title, subtitle, all, morning, afternoon }) => {
            // 全国の表でも地域を明示し、前回見た町に切り替わるのを防ぐ。
            const href = explorerPath({
              area: { prefecture, municipality: '' },
              filters: { ...DEFAULT_FILTERS, scope: 'intersection' },
              placeId: id,
            })
            return (
              <tr key={id}>
                <th scope="row">
                  <a className="flex min-h-11 flex-col justify-center leading-6" href={href}>
                    <span className={link}>{title}</span>
                    <span className="font-normal text-ink-soft">{prefectureName(prefecture)}{subtitle}</span>
                  </a>
                </th>
                <td className="text-base font-bold">{all}</td>
                <td>{morning}</td>
                <td>{afternoon}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="mt-3 space-y-2 text-sm leading-6 text-ink-soft">
        <p>
          {BRAND.name}が<a className={link} href={ACCIDENT_SOURCE}>警察庁の人身事故データ</a>を使い、代表地点から半径{radiusMeters}m以内の事故をまとめました。過半数が交差点かその付近で起きた地点を掲載しています。高速道路・自動車専用道や位置が分からない事故は除きます。
        </p>
        <p>通学以外も含む全年齢の件数です。地点によって交通量が異なり、朝と午後では集計時間の長さも違うため、件数だけでは危険度を比べられません。</p>
        <p>
          交差点名は<a className={link} href={osm}>© OpenStreetMap contributors</a>（ODbL、{junctionNamesAt}時点）、町名は<a className={link} href={estat}>令和2年国勢調査の町丁・字等の境界（総務省統計局）</a>を加工した目安です。
        </p>
      </div>
    </section>
  )
}
