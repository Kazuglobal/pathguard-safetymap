import { SchoolTimeLinks } from '@/components/accidents/school-time-links'
import { ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { WEEKDAY_CSV, weekdayHours } from '@/lib/accidents/weekday-hours'
import { BRAND } from '@/lib/brand'
import { TOWN_YEARS, countText, sum } from '@/lib/lp-town'
import { ACCIDENT_REPORT_UPDATED, OPERATOR_SCHEMA, absoluteUrl } from '@/lib/seo'
import { statisticsTable } from './hourly-table'

const { first, last } = TOWN_YEARS
const datasetName = '平日の交通事故件数（全国・都道府県別）'
const description = `${first}〜${last}年に全国で起きた平日の人身事故${countText(sum(weekdayHours().map(([all]) => all)))}を、発生時刻と都道府県別に集計しました。土日祝、高速道路・自動車専用道、位置が分からない事故を除きます。`
const url = absoluteUrl('/accidents/prefectures#weekday')

export const weekdayDataset = {
  '@type': 'Dataset', '@id': url, url, name: datasetName, description,
  creator: OPERATOR_SCHEMA, dateModified: ACCIDENT_REPORT_UPDATED, citation: ACCIDENT_SOURCE,
  temporalCoverage: `${first}-01-01/${last}-12-31`,
  spatialCoverage: { '@type': 'Place', name: '日本' },
  variableMeasured: ['人身事故件数', '歩行者が関わった事故件数', '自転車が関わった事故件数'],
  distribution: { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: absoluteUrl(WEEKDAY_CSV) },
}

export function WeekdayReport({ code, name }: { code?: string; name: string }) {
  const hours = weekdayHours(code)
  return (
    <section id="weekday" className="scroll-mt-16 rounded-2xl border border-forest/20 bg-white p-4 sm:p-5">
      <h2 className="text-xl font-bold">{name}の平日朝・午後の事故</h2>
      <p className="mt-2 text-sm leading-6">
        {first}〜{last}年の登下校に重なる時間帯を抜き出しました。通勤中の人や学校の長期休みも含む、全年齢の人身事故です。
      </p>
      <table className={statisticsTable} aria-label={`${name}の平日の人身事故件数（件）`}>
        <thead><tr><th scope="col">時刻</th><th scope="col">全体</th><th scope="col">歩行者</th><th scope="col">自転車</th></tr></thead>
        <tbody>
          {[7, 8, 14, 15, 16].map(hour => (
            <tr key={hour}>
              <th scope="row">{hour}時台</th>
              {hours[hour].map((value, index) => <td key={index}>{value.toLocaleString('ja-JP')}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm leading-6 text-ink-soft">
        単位は件。「全体」は車同士の事故なども含みます。歩行者・自転車はそれぞれが当事者AまたはBの件数で、両方に該当する事故があります。
      </p>
      <p className="mt-2 text-sm leading-6">
        {code ? '土日祝、高速道路・自動車専用道、位置が分からない事故を除きます。' : ''}
        地図の一覧に出ない、1件だけの場所も数えています。交通量が異なるため、件数だけで危険度は比べられません。
      </p>
      {code && <SchoolTimeLinks prefecture={code} />}
      <div className="mt-5 border-t border-ink/10 pt-4 text-sm leading-6">
        <h3 className="font-bold">{datasetName}</h3>
        {!code && <p className="mt-1">{description}</p>}
        <a className="inline-flex min-h-11 items-center font-bold text-forest-strong underline underline-offset-4" href={WEEKDAY_CSV} download>
          24時間分のCSVをダウンロード
        </a>
        <p className="text-ink-soft">
          警察庁「<a href={ACCIDENT_SOURCE} className="underline underline-offset-4">交通事故統計情報のオープンデータ</a>」の本票を{BRAND.name}（{BRAND.operator.name}）が集計・加工。
          <time dateTime={ACCIDENT_REPORT_UPDATED}>{ACCIDENT_REPORT_UPDATED.replaceAll('-', '/')}</time> 更新
        </p>
      </div>
    </section>
  )
}
