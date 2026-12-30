import { cache } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { SchoolRouteDocuments } from '@/components/accidents/school-route-documents'
import { explorerPath } from '@/lib/accidents/explorer-url'
import { DEFAULT_FILTERS } from '@/lib/accidents/places'
import { ACCIDENT_PREFECTURES, ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { INSPECTION_REPORTS, inspectionCounts } from '@/lib/accidents/school-route-inspections'
import { schoolRouteSources } from '@/lib/accidents/school-route-sources'
import { BRAND } from '@/lib/brand'
import { TOWN_YEARS, accidentMapUrl, countText, sum } from '@/lib/lp-town'
import { ACCIDENT_REPORT_UPDATED, absoluteUrl, breadcrumbList, jsonLdString, publicPageMetadata } from '@/lib/seo'

import { HourlyTable, statisticsTable } from '../hourly-table'
import { INTERSECTION_NAME_SOURCES, IntersectionTable } from '../intersections'
import { loadPrefecture } from '../load-prefecture'
import { WeekdayReport, WeekdayTownTable } from '../weekday-report'

type Props = { params: Promise<{ code: string }> }

// Workers の初回リクエストでは生成済みページがキャッシュにないことがある。
// 再生成を許可し、未対応のコードは reportFor で読み込み前に 404 にする。
export function generateStaticParams() {
  return ACCIDENT_PREFECTURES.map(({ code }) => ({ code }))
}

// 紹介ページのグラフと同じ集計をビルド時に読む。URL から任意のファイル名を受け取らない。
const reportFor = cache(async (code: string) => {
  const region = ACCIDENT_PREFECTURES.find(item => item.code === code)
  if (!region) notFound()
  const { walk, bike, towns } = await loadPrefecture(region)
  // 市区町村を特定できない記録（沖縄県の 995・996 など）も県計には含まれる。
  const rows = towns.map(town => ({ ...town, walk: sum(town.walk), bike: sum(town.bike) }))
  const unknownWalk = sum(walk) - rows.reduce((total, town) => total + town.walk, 0)
  const unknownBike = sum(bike) - rows.reduce((total, town) => total + town.bike, 0)
  if (unknownWalk < 0 || unknownBike < 0) throw new Error('市区町村の合計が都道府県の事故件数を超えています')
  const { name, path } = region
  const title = `${name}の交通事故統計｜交差点・市区町村別の事故マップ`
  const description = `${TOWN_YEARS.first}〜${TOWN_YEARS.last}年の${TOWN_YEARS.count}年間に、${name}で歩行者が関わった人身事故は${countText(sum(walk))}、自転車が関わった人身事故は${countText(sum(bike))}です。`
  return { name, path, title, description, walk, bike, rows, unknownWalk, unknownBike }
})

export async function generateMetadata({ params }: Props) {
  const { path, title, description } = await reportFor((await params).code)
  return publicPageMetadata(path, title, description)
}

const link = 'font-bold text-forest-strong underline underline-offset-4'

export default async function PrefecturePage({ params }: Props) {
  const { code } = await params
  const { name, path, title, description, walk, bike, rows, unknownWalk, unknownBike } = await reportFor(code)
  const sources = schoolRouteSources(code)
  const inspection = inspectionCounts(code)
  const schema = {
    '@context': 'https://schema.org', '@type': 'WebPage', name: title, description,
    url: absoluteUrl(path), inLanguage: 'ja-JP', citation: [ACCIDENT_SOURCE, ...sources.map(source => source.url), INSPECTION_REPORTS[1], ...INTERSECTION_NAME_SOURCES],
    dateModified: ACCIDENT_REPORT_UPDATED,
    isPartOf: { '@id': absoluteUrl('/#website') },
    breadcrumb: breadcrumbList([{ name: '交通事故マップ', path: '/accidents' }, { name: '全国の交通事故統計', path: '/accidents/prefectures' }, { name, path }]),
  }

  return (
    <main className="min-h-screen bg-paper text-ink">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema) }} />
      <div className="mx-auto max-w-5xl px-4 py-7 leading-7 sm:px-8 sm:py-12">
        <nav aria-label="パンくず" className="flex flex-wrap gap-x-2 text-sm">
          <Link href="/lp" prefetch={false} className={link}>{BRAND.name}</Link> › <a href="/accidents" className={link}>交通事故マップ</a> › <Link href="/accidents/prefectures" prefetch={false} className={link}>全国の交通事故統計</Link> › {name}
        </nav>
        <h1 className="mt-7 text-2xl font-bold sm:text-4xl">{name}の交通事故統計</h1>
        <p className="mt-4 max-w-3xl text-lg font-bold leading-8">{description}</p>
        <p className="mt-2 max-w-3xl">警察庁の記録から、土日祝を含む全日・全年齢を集計しました。歩行者と自転車の事故は両方に含むため、件数は合算できません。</p>
        <div className="my-5 flex flex-wrap gap-3">
          <a href={accidentMapUrl(code, '', 'walk')} className="rounded-xl bg-forest-strong px-5 py-3 font-bold text-white">歩行者の事故を地図で見る</a>
          <a href={accidentMapUrl(code, '', 'bike')} className="rounded-xl border border-forest-strong px-5 py-3 font-bold text-forest-strong">自転車の事故を地図で見る</a>
        </div>
        <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="統計を選ぶ">
          <a className={link} href="#intersections">交差点周辺の地図と件数</a>{' '}
          <a className={link} href="#school-route">通学路の資料と事故マップ</a>{' '}
          <a className={link} href="#hourly">時間帯別</a>{' '}
          <a className={link} href="#municipalities">市区町村別（全日）</a>{' '}
          <a className={link} href="#weekday-towns">市区町村別（平日の朝と午後）</a>{' '}
          <a className={link} href="#weekday">平日の朝と午後・CSV</a>{' '}
          <Link href="/accidents/prefectures" prefetch={false} className={link}>ほかの都道府県</Link>
        </nav>
        <section id="school-route" className="my-7 scroll-mt-16 rounded-2xl bg-white p-5">
          <h2 className="text-lg font-bold">{name}の通学路の危険箇所</h2>
          <p className="my-2 text-sm leading-6">地域の資料で対象の学校と点検年度を確認し、同じ市区町村の交通事故マップと見比べましょう。事故統計は通学以外も含む地域全体の件数です。学校指定の通学路は学校の最新の案内で確かめてください。</p>
          <SchoolRouteDocuments name={name} code={code} compare />
          <a href="/lp/school-route-safety#local-maps" className={`mt-2 inline-flex min-h-11 items-center ${link}`}>通学路マップと点検シートを見る</a>
          <div className="mt-3 border-t border-ink-faint pt-3 text-sm leading-6">
            <h3 className="font-bold">小学校の通学路合同点検の結果</h3>
            <p className="mt-1">
              2021年に始まった市町村立小学校の合同点検で、{name}では{inspection.required.toLocaleString('ja-JP')}か所に対策が必要とされました。
              2026年3月末時点で{inspection.completed2026.toLocaleString('ja-JP')}か所は当初の対策が済み、残る{inspection.temporary.toLocaleString('ja-JP')}か所も暫定対策を実施済みです。
            </p>
            <p className="mt-1 text-ink-soft">文部科学省・国土交通省・警察庁の公表資料を{BRAND.name}が加工しました。点検箇所と事故の発生地点は一致するとは限りません。</p>
            <div className="flex flex-wrap gap-x-5">
              <a className={`inline-flex min-h-11 items-center ${link}`} href={INSPECTION_REPORTS[1]}>都道府県別の原表（PDF）</a>{' '}
              <a className={`inline-flex min-h-11 items-center ${link}`} href="/lp/school-route-safety#inspection-status">全国の対策状況とCSV</a>
            </div>
          </div>
          <div className="mt-3 border-t border-ink-faint pt-3 text-sm leading-6 text-ink-soft">
            <p>歩行者・自転車の全日集計では、{BRAND.name}が警察庁の本票（{TOWN_YEARS.first}〜{TOWN_YEARS.last}年）から、当事者AまたはBが歩行者か自転車の人身事故を数えました。物損のみの事故は除いています。</p>
            <a className={`inline-flex min-h-11 items-center ${link}`} href={ACCIDENT_SOURCE}>警察庁の交通事故オープンデータ</a>
          </div>
        </section>
        <IntersectionTable code={code} name={name} />
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <div className="space-y-8">
            <HourlyTable name={name} walk={walk} bike={bike} />
            <WeekdayReport name={name} code={code} />
          </div>
          <section id="municipalities" className="scroll-mt-16">
            <h2 className="text-xl font-bold">市区町村別の人身事故件数（全日）</h2>
            <p className="mt-2 text-sm text-ink-soft">地域名からその町の地図を開けます。地図では高速道路などの事故や、位置がわからない事故を除いています。</p>
            <table className={statisticsTable} aria-label={`${name}の市区町村別人身事故件数`}>
              <thead><tr><th scope="col">市区町村</th><th scope="col">歩行者（件）</th><th scope="col">自転車（件）</th></tr></thead>
              <tbody>
                {rows.map(town => (
                  <tr key={town.code}>
                    <th scope="row">
                      <a className={`inline-block py-1 ${link}`} href={explorerPath({ area: { prefecture: code, municipality: town.code }, filters: DEFAULT_FILTERS, placeId: '' })}>
                        {town.name}
                      </a>
                    </th>
                    <td>{town.walk.toLocaleString('ja-JP')}</td>
                    <td>{town.bike.toLocaleString('ja-JP')}</td>
                  </tr>
                ))}
                {(unknownWalk > 0 || unknownBike > 0) && (
                  <tr><th scope="row">市区町村不明</th><td>{unknownWalk}</td><td>{unknownBike}</td></tr>
                )}
              </tbody>
            </table>
          </section>
        </div>
        <WeekdayTownTable code={code} name={name} towns={rows} />
        <p className="mt-8"><Link href="/accidents/prefectures" prefetch={false} className={link}>都道府県別の交通事故統計に戻る</Link></p>
      </div>
    </main>
  )
}
