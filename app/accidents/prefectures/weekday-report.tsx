import { SchoolTimeLinks } from '@/components/accidents/school-time-links'
import { parseAreaIndex } from '@/lib/accidents/areas'
import { ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { weekdayAreaId } from '@/lib/accidents/weekday-area'
import { WEEKDAY_CSV, weekdayHours } from '@/lib/accidents/weekday-hours'
import { WEEKDAY_TOWNS_CSV, hasWeekdayCounts, weekdayCounts } from '@/lib/accidents/weekday-towns'
import { BRAND } from '@/lib/brand'
import { TOWN_YEARS, countText, sum } from '@/lib/lp-town'
import { ACCIDENT_REPORT_UPDATED, OPERATOR_SCHEMA, absoluteUrl } from '@/lib/seo'
import areas from '@/public/data/accidents/areas.json'
import { statisticsTable } from './hourly-table'

const { first, last } = TOWN_YEARS
// 交差点の表など、ページだけを更新した日と区別する。
const csvUpdated = '2026-12-28'
const datasetName = '平日の交通事故件数（全国・都道府県別）'
const description = `${first}〜${last}年に全国で起きた平日の人身事故${countText(sum(weekdayHours().map(([all]) => all)))}を、発生時刻と都道府県別に集計しました。土日祝、高速道路・自動車専用道、位置が分からない事故を除きます。`
const townName = '市区町村別の平日朝・午後の交通事故件数'
const townDescription = `${first}〜${last}年の平日7〜8時台と14〜16時台の人身事故を市区町村別に集計しました。全年齢を対象に、土日祝、高速道路・自動車専用道、位置が分からない事故を除いています。`

function dataset(id: string, name: string, description: string, csv: string) {
  const url = absoluteUrl('/accidents/prefectures#' + id)
  return {
    '@type': 'Dataset', '@id': url, url, name, description,
    creator: OPERATOR_SCHEMA, dateModified: csvUpdated, citation: ACCIDENT_SOURCE,
    temporalCoverage: `${first}-01-01/${last}-12-31`,
    spatialCoverage: { '@type': 'Place', name: '日本' },
    variableMeasured: ['人身事故件数', '歩行者が関わった事故件数', '自転車が関わった事故件数'],
    distribution: { '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: absoluteUrl(csv) },
  }
}

export const weekdayDatasets = [
  dataset('weekday', datasetName, description, WEEKDAY_CSV),
  dataset('weekday-towns', townName, townDescription, WEEKDAY_TOWNS_CSV),
]

const download = 'inline-flex min-h-11 items-center font-bold text-forest-strong underline underline-offset-4'
const times = [{ key: 'morning', label: '朝' }, { key: 'afternoon', label: '午後' }] as const
const period = `${first}〜${last}年の平日`
const slots = '朝7〜8時台・午後14〜16時台'

function CountCells({ counts, time }: { counts: ReturnType<typeof weekdayCounts>; time: 'morning' | 'afternoon' }) {
  return (
    <>
      <td>{counts.all[time].toLocaleString('ja-JP')}</td>
      <td>{counts.pedestrian[time].toLocaleString('ja-JP')}</td>
      <td>{counts.bicycle[time].toLocaleString('ja-JP')}</td>
    </>
  )
}

function TownDownload() {
  return (
    <div className="mt-2 text-sm leading-6">
      <a className={download} href={WEEKDAY_TOWNS_CSV} download>全国の市区町村別CSVをダウンロード</a>
      <p className="text-ink-soft">全国版のCSVには政令指定都市を区ごとに収録し、区の再編があった浜松市は市全体で載せています。沖縄県の一部は「市区町村不明」としています。</p>
    </div>
  )
}

export function WeekdayReport({ code, name }: { code?: string; name: string }) {
  const hours = weekdayHours(code)
  const counts = weekdayCounts(code ?? 'jp')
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
        <tfoot className="bg-paper font-bold">
          {times.map(({ key, label }) => (
            <tr key={key}><th scope="row">{label}計</th><CountCells counts={counts} time={key} /></tr>
          ))}
        </tfoot>
      </table>
      <p className="mt-2 text-sm leading-6 text-ink-soft">
        単位は件。朝は7〜8時台の2時間、午後は14〜16時台の3時間です。「全体」は車同士の事故なども含みます。歩行者・自転車はそれぞれが当事者AまたはBの件数で、両方に該当する事故があります。
      </p>
      <p className="mt-2 text-sm leading-6">
        {code ? '土日祝、高速道路・自動車専用道、位置が分からない事故を除きます。' : ''}
        地図の一覧に出ない、1件だけの場所も数えています。交通量が異なるため、件数だけで危険度は比べられません。
      </p>
      {code && <SchoolTimeLinks prefecture={code} />}
      <div className="mt-5 border-t border-ink/10 pt-4 text-sm leading-6">
        <h3 className="font-bold">{datasetName}</h3>
        {!code && <p className="mt-1">{description}</p>}
        <a className={download} href={WEEKDAY_CSV} download>
          24時間分のCSVをダウンロード
        </a>
        {code ? (
          <p><a className={download} href="#weekday-towns">市区町村別の朝と午後の表・CSVへ</a></p>
        ) : (
          <div id="weekday-towns" className="mt-3 scroll-mt-16 border-t border-ink/10 pt-4">
            <h3 className="font-bold">{townName}</h3>
            <p className="mt-1">{townDescription}</p>
            <TownDownload />
          </div>
        )}
        <p className="mt-3 text-ink-soft">
          警察庁「<a href={ACCIDENT_SOURCE} className="underline underline-offset-4">交通事故統計情報のオープンデータ</a>」の本票を{BRAND.name}（{BRAND.operator.name}）が集計・加工。
          ページ更新日 <time dateTime={ACCIDENT_REPORT_UPDATED}>{ACCIDENT_REPORT_UPDATED.replaceAll('-', '/')}</time>
          （CSV更新日 {csvUpdated.replaceAll('-', '/')}）
        </p>
      </div>
    </section>
  )
}

type TownProps = { code: string; name: string; towns: { code: string; name: string }[] }

const { cities } = parseAreaIndex(areas)
const target = 'scroll-mt-24 sm:scroll-mt-20 target:bg-forest-soft target:outline target:outline-2 target:outline-forest-strong'
const permalink = 'inline-flex min-h-11 items-center text-forest-strong underline underline-offset-4'

// 表とCSVは各区を1回ずつ数える。市の計は別に示し、すでに表にある浜松市は重ねない。
function CitySubtotals({ code, towns }: Pick<TownProps, 'code' | 'towns'>) {
  const subtotals = cities.filter(city => city.code.startsWith(code) && !towns.some(town => town.code === city.code))
  if (!subtotals.length) return null
  return (
    <div className="mt-4 text-sm leading-6">
      <h3 className="font-bold">政令指定都市の合計</h3>
      <p>下の表の各区を合計した件数です。市全体の合計は区別のCSVに含めていません。</p>
      <dl className="mt-2 grid gap-2">
        {subtotals.map(city => {
          const counts = weekdayCounts(city.code)
          const id = weekdayAreaId(city.code)
          return (
            <div key={id} id={id} className={`${target} rounded-lg bg-white px-3 pb-3`}>
              <dt className="flex flex-wrap items-center justify-between gap-x-2 font-bold">
                <a href={'#' + id} className={permalink}>{city.name}全体</a>
                <a href="#weekday-towns" className={`${permalink} text-xs`}>集計条件・CSV</a>
                <span className="mb-1 w-full text-xs font-normal text-ink-soft">{period}　<span className="inline-block">{slots}</span></span>
              </dt>
              {times.map(({ key, label }) => (
                <dd key={key} className="mt-1 tabular-nums">
                  <strong>{label}{countText(counts.all[key])}</strong>
                  <span className="block sm:inline">（歩行者{countText(counts.pedestrian[key])}、自転車{countText(counts.bicycle[key])}）</span>
                </dd>
              ))}
            </div>
          )
        })}
      </dl>
    </div>
  )
}

export function WeekdayTownTable({ code, name, towns }: TownProps) {
  const unknown = code + '-unknown'
  const rows = hasWeekdayCounts(unknown) ? [...towns, { code: unknown, name: '市区町村不明' }] : towns
  return (
    <section id="weekday-towns" className="mx-auto mt-10 max-w-3xl scroll-mt-16">
      <h2 className="text-xl font-bold">{name}の市区町村別の事故件数（平日の朝と午後）</h2>
      <p className="mt-2 text-sm leading-6">
        {first}〜{last}年の朝7〜8時台（2時間）と午後14〜16時台（3時間）の合計です。時間の長さや交通量が異なるため、件数だけで危険度は比べられません。
      </p>
      <p className="mt-2 text-sm leading-6">
        警察庁「<a className="underline underline-offset-4" href={ACCIDENT_SOURCE}>交通事故統計情報のオープンデータ</a>」を{BRAND.name}が加工。全年齢の人身事故から、土日祝、高速道路・自動車専用道、位置が分からない事故を除いています。歩行者と自転車の両方が関わる事故は両方に含みます。
      </p>
      <TownDownload />
      <p className="mt-3 text-sm leading-6">地域名を選んでブラウザのURLをコピーすると、その地域の件数を直接開くリンクを共有できます。</p>
      <CitySubtotals code={code} towns={towns} />
      <table className="mt-4 w-full text-right text-sm tabular-nums [&_th]:py-2 [&_td]:py-2 [&_tr]:border-b [&_tr]:border-ink/10" aria-label={`${name}の市区町村別・時間帯別の平日の人身事故件数（件）`}>
        <thead className="sticky top-0 bg-paper">
          <tr>
            <th colSpan={5} className="text-left text-xs font-normal">
              <div className="flex flex-wrap justify-between gap-x-2">
                <a href="#weekday-towns" className="underline underline-offset-4">{name}の平日（{first}〜{last}年・件）</a>
                <span>{slots}</span>
              </div>
            </th>
          </tr>
          <tr>
            <th scope="col" className="text-left">市区町村</th><th scope="col" className="text-center">時間帯</th>
            <th scope="col">全体</th><th scope="col">歩行者</th><th scope="col">自転車</th>
          </tr>
        </thead>
        {rows.map(town => {
          const counts = weekdayCounts(town.code)
          const id = weekdayAreaId(town.code)
          return (
            <tbody key={town.code} id={id} className={`${target} even:bg-white`}>
              {times.map(({ key: time, label }) => (
                <tr key={time}>
                  {time === 'morning' && (
                    <th scope="rowgroup" rowSpan={2} className="pr-2 text-left">
                      <a href={'#' + id} aria-label={`${town.name}の朝と午後の件数へのリンク`} className={permalink}>{town.name}</a>
                    </th>
                  )}
                  <th scope="row" className="whitespace-nowrap text-center font-normal">{label}</th>
                  <CountCells counts={counts} time={time} />
                </tr>
              ))}
            </tbody>
          )
        })}
      </table>
      <a className={download} href="#municipalities">市区町村別の地図と全日の件数に戻る</a>
    </section>
  )
}
