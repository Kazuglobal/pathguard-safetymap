import { Suspense } from 'react'
import Link from 'next/link'

import { AboutData } from '@/components/accidents/about-data'
import AccidentExplorer from '@/components/accidents/explorer'
import { MapLoading } from '@/components/accidents/map-loading'
import { PrefectureLinks } from '@/components/accidents/prefecture-links'
import { BrandLogo } from '@/components/brand/brand-logo'
import { ACCIDENT_PLACES_META } from '@/lib/accidents/places'
import { ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { ACCIDENT_MAP_UPDATED, absoluteUrl, breadcrumbList, jsonLdString, publicPageMetadata } from '@/lib/seo'

const { firstYear, lastYear } = ACCIDENT_PLACES_META
const DESCRIPTION = `全国の交通事故マップ。市区町村・学校名・現在地から、事故が多い交差点や道路を無料で検索できます。警察庁の${firstYear}〜${lastYear}年の人身事故を、歩行者・自転車や登下校の時間帯で絞り込めます。`

const title = '交通事故マップ｜全国の事故が多い交差点・道路を検索'
export const metadata = publicPageMetadata('/accidents', title, DESCRIPTION)

const schema = {
  '@context': 'https://schema.org', '@type': 'WebPage', name: title, description: DESCRIPTION,
  url: absoluteUrl('/accidents'), inLanguage: 'ja-JP', citation: ACCIDENT_SOURCE,
  dateModified: ACCIDENT_MAP_UPDATED,
  isPartOf: { '@id': absoluteUrl('/#website') },
  breadcrumb: breadcrumbList([{ name: '交通事故マップ', path: '/accidents' }]),
}

export default function Page() {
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
          <Link className="inline-block font-bold text-forest-strong underline underline-offset-4" href="/accidents/prefectures">全国・都道府県別の統計を見る</Link>
        </p>
      </header>
      <Suspense fallback={<MapLoading />}>
        <AccidentExplorer />
      </Suspense>
      <PrefectureLinks />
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
