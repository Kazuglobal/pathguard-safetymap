import { Suspense } from 'react'
import Link from 'next/link'

import { AboutData } from '@/components/accidents/about-data'
import AccidentExplorer from '@/components/accidents/explorer'
import { MapLoading } from '@/components/accidents/map-loading'
import { PrefectureLinks } from '@/components/accidents/prefecture-links'
import { WeekdayDistribution, gridDataset } from '@/components/accidents/weekday-distribution'
import { BrandLogo } from '@/components/brand/brand-logo'
import { ACCIDENT_PLACES_META } from '@/lib/accidents/places'
import { ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { weekdayCounts } from '@/lib/accidents/weekday-towns'
import { countText } from '@/lib/lp-town'
import { ACCIDENT_MAP_UPDATED, absoluteUrl, breadcrumbList, jsonLdString, primaryImageOfPage, publicPageMetadata } from '@/lib/seo'

const { firstYear, lastYear } = ACCIDENT_PLACES_META
const DESCRIPTION = `全国の交通事故マップ。市区町村・学校名・現在地から、事故が多い交差点や道路を無料で検索できます。警察庁の${firstYear}〜${lastYear}年の人身事故を、歩行者・自転車や登下校の時間帯で絞り込めます。`

const title = '交通事故マップ｜全国の事故が多い交差点・道路を検索'
export const metadata = publicPageMetadata('/accidents', title, DESCRIPTION)

const schema = {
  '@context': 'https://schema.org', '@type': 'WebPage', name: title, description: DESCRIPTION,
  url: absoluteUrl('/accidents'), inLanguage: 'ja-JP', citation: ACCIDENT_SOURCE,
  dateModified: ACCIDENT_MAP_UPDATED,
  primaryImageOfPage: primaryImageOfPage('/accidents'),
  hasPart: gridDataset,
  isPartOf: { '@id': absoluteUrl('/#website') },
  breadcrumb: breadcrumbList([{ name: '交通事故マップ', path: '/accidents' }]),
}

export default function Page() {
  const { all, pedestrian, bicycle } = weekdayCounts('jp')
  return (
    <main className="min-h-screen bg-paper text-ink">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema) }} />
      <header className="mx-auto max-w-6xl px-4 pb-3 pt-2">
        <div className="flex items-center justify-between">
          <Link href="/landing" prefetch={false} aria-label="PathGuardian のホーム" className="flex min-h-11 items-center"><BrandLogo size="sm" /></Link>
          <Link href="/map" prefetch={false} className="flex min-h-11 items-center text-sm font-bold text-forest-strong underline-offset-4 hover:underline">通学路の地図へ</Link>
        </div>
        <h1 className="text-[1.375rem] font-bold leading-snug sm:text-3xl">全国の交通事故マップ</h1>
        <p className="mt-1 text-[15px] leading-6 text-ink-soft">
          市区町村・学校名・現在地から事故が多い交差点や道路を無料で検索。警察庁の{firstYear}〜{lastYear}年の人身事故が対象です。{' '}
          <span className="inline-flex flex-wrap gap-x-4 font-bold text-forest-strong">
            <Link className="underline underline-offset-4" href="/accidents/prefectures">都道府県別の統計</Link>
            <a className="underline underline-offset-4" href="#weekday-distribution">朝と午後の分布図</a>
          </span>
        </p>
      </header>
      <Suspense fallback={<MapLoading />}>
        <AccidentExplorer />
      </Suspense>
      <PrefectureLinks />
      <section className="mx-auto max-w-6xl px-4 pt-8" aria-labelledby="weekday-summary">
        <h2 id="weekday-summary" className="text-xl font-bold">登下校の時間帯に、どんな事故が起きていますか？</h2>
        <p className="mt-2 max-w-3xl leading-7">
          全国で{firstYear}〜{lastYear}年の平日朝7〜8時台に起きた人身事故は{countText(all.morning)}で、歩行者が関わった事故は{countText(pedestrian.morning)}、自転車は{countText(bicycle.morning)}でした。午後14〜16時台は{countText(all.afternoon)}で、歩行者が{countText(pedestrian.afternoon)}、自転車が{countText(bicycle.afternoon)}です。
        </p>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-soft">
          通学以外も含む全年齢の集計で、歩行者と自転車の両方に該当する事故があります。朝は2時間、午後は3時間で、交通量も異なるため、件数だけで危険度は比べられません。
        </p>
        <Link href="/accidents/prefectures#weekday-towns" prefetch={false} className="inline-flex min-h-11 items-center font-bold text-forest-strong underline underline-offset-4">市区町村別の集計とCSVを見る</Link>
        <WeekdayDistribution />
      </section>
      <AboutData />
      <nav aria-label="あわせて見る" className="mx-auto max-w-6xl px-4 pb-10">
        <ul className="flex flex-col gap-x-8 sm:flex-row">
          <li><Link className="inline-flex min-h-11 items-center font-bold text-forest-strong underline underline-offset-4" href="/accidents/replay">学校や住所のまわりの事故を、時間ごとに再生する</Link></li>
          <li><Link className="inline-flex min-h-11 items-center font-bold text-forest-strong underline underline-offset-4" href="/lp/school-route-safety">通学路の危険箇所マップと自治体の点検結果を探す</Link></li>
        </ul>
      </nav>
    </main>
  )
}
