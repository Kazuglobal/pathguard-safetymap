import Link from 'next/link'

import { ACCIDENT_PREFECTURES, ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { BRAND } from '@/lib/brand'
import { NATIONAL_HOURS, TOWN_YEARS, countText, sum } from '@/lib/lp-town'
import { ACCIDENT_REPORT_UPDATED, absoluteUrl, breadcrumbList, jsonLdString, publicPageMetadata } from '@/lib/seo'
import { HourlyTable, statisticsTable } from './hourly-table'
import { INTERSECTION_NAME_SOURCES, IntersectionTable } from './intersections'
import { loadPrefecture } from './load-prefecture'
import { WeekdayReport, weekdayDatasets } from './weekday-report'

const path = '/accidents/prefectures'
const title = '全国の交通事故統計｜都道府県別・時間帯別の件数とCSV'
const description = `${TOWN_YEARS.first}〜${TOWN_YEARS.last}年の${TOWN_YEARS.count}年間に、全国で歩行者が関わった人身事故は${countText(sum(NATIONAL_HOURS.walk))}、自転車が関わった人身事故は${countText(sum(NATIONAL_HOURS.bike))}です。`
const link = 'font-bold text-forest-strong underline underline-offset-4'
export const metadata = publicPageMetadata(path, title, description)

const schema = {
  '@context': 'https://schema.org', '@type': 'WebPage', name: title, description,
  url: absoluteUrl(path), inLanguage: 'ja-JP', citation: [ACCIDENT_SOURCE, ...INTERSECTION_NAME_SOURCES],
  dateModified: ACCIDENT_REPORT_UPDATED, hasPart: weekdayDatasets,
  isPartOf: { '@id': absoluteUrl('/#website') },
  breadcrumb: breadcrumbList([{ name: '交通事故マップ', path: '/accidents' }, { name: '全国の交通事故統計', path }]),
}

export default async function NationalReport() {
  const rows = await Promise.all(ACCIDENT_PREFECTURES.map(async region => {
    const { walk, bike } = await loadPrefecture(region)
    return { ...region, walk: sum(walk), bike: sum(bike) }
  }))

  return (
    <main className="min-h-screen bg-paper text-ink">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema) }} />
      <div className="mx-auto max-w-5xl px-4 py-7 leading-7 sm:px-8 sm:py-12">
        <nav aria-label="パンくず" className="flex flex-wrap gap-x-2 text-sm">
          <Link href="/lp" prefetch={false} className={link}>{BRAND.name}</Link> › <a href="/accidents" className={link}>交通事故マップ</a> › 全国の交通事故統計
        </nav>
        <h1 className="mt-6 text-2xl font-bold sm:text-4xl">全国の交通事故統計</h1>
        <p className="mt-4 max-w-3xl text-lg font-bold leading-8">{description}</p>
        <p className="mt-2 max-w-3xl">土日祝を含む全日・全年齢の集計です。歩行者と自転車の事故は両方に含むため、件数は合算できません。</p>
        <nav aria-label="統計を選ぶ" className="my-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <a href="#regions" className={link}>都道府県別</a>
          <a href="#intersections" className={link}>交差点周辺の地図と件数</a>
          <a href="#hourly" className={link}>全国の時間帯別</a>
          <a href="#weekday" className={link}>平日の朝と午後・CSV</a>
          <a href="#weekday-towns" className={link}>市区町村別のCSV</a>
          <a href="/accidents" className={link}>事故が多い場所を地図で見る</a>
        </nav>
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <section id="regions" className="scroll-mt-20">
            <h2 className="text-xl font-bold">都道府県別の人身事故件数</h2>
            <p className="mt-2 text-sm">地域名を選ぶと市区町村別の件数がわかります。人口や交通量が異なるため、件数だけで危険度を比べることはできません。</p>
            <table className={statisticsTable} aria-label="都道府県別の人身事故件数">
              <thead><tr><th scope="col">都道府県</th><th scope="col">歩行者（件）</th><th scope="col">自転車（件）</th></tr></thead>
              <tbody>
                {rows.map(region => (
                  <tr key={region.code}>
                    <th scope="row"><Link href={region.path} prefetch={false} className={`inline-block py-1 ${link}`}>{region.name}</Link></th>
                    <td>{region.walk.toLocaleString('ja-JP')}</td>
                    <td>{region.bike.toLocaleString('ja-JP')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <div className="space-y-6">
            <HourlyTable name="全国" {...NATIONAL_HOURS} />
            <Link href="/accidents/replay" prefetch={false} className={`inline-block ${link}`}>学校や住所のまわりの事故を時間帯別マップで見る</Link>
            <WeekdayReport name="全国" />
            <section className="rounded-2xl bg-white p-5">
              <h2 className="text-lg font-bold">全日の集計方法</h2>
              <p className="my-2">警察庁「<a href={ACCIDENT_SOURCE} className={link}>交通事故統計情報のオープンデータ</a>」の本票を{BRAND.name}が集計しました。物損のみの事故を除き、当事者AまたはBが歩行者・自転車の事故が対象です。通学以外の事故も含みます。</p>
              <a href="/lp/school-route-safety" className={link}>親子で通学路の危険箇所を点検する方法</a>
            </section>
          </div>
        </div>
        <IntersectionTable code="jp" name="全国" />
      </div>
    </main>
  )
}
