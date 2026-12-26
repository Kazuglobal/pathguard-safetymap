import { Suspense } from 'react'
import Link from 'next/link'

import { AboutData } from '@/components/accidents/about-data'
import AccidentExplorer from '@/components/accidents/explorer'
import { BrandLogo } from '@/components/brand/brand-logo'
import { ACCIDENT_PLACES_META } from '@/lib/accidents/places'
import { publicPageMetadata } from '@/lib/seo'

const { firstYear, lastYear } = ACCIDENT_PLACES_META
const DESCRIPTION = `警察庁の交通事故オープンデータ(${firstYear}〜${lastYear}年)から、市区町村ごとに歩行者・自転車の事故が多い交差点や道路を、地図と一覧で調べられます。現在地や学校のまわり、登下校の時間でもしぼれます。`

export const metadata = publicPageMetadata('/accidents', '町の交通事故が多い場所を地図で調べる', DESCRIPTION)

export default function Page() {
  return (
    <main className="min-h-screen bg-paper text-ink">
      <header className="mx-auto max-w-6xl px-4 pb-3 pt-2">
        <div className="flex items-center justify-between">
          <Link href="/landing" aria-label="PathGuardian のホーム" className="flex min-h-11 items-center"><BrandLogo size="sm" /></Link>
          <Link href="/map" className="flex min-h-11 items-center text-sm font-bold text-forest-strong underline-offset-4 hover:underline">通学路の地図へ</Link>
        </div>
        <h1 className="text-[1.375rem] font-bold leading-snug sm:text-3xl">あなたの町の交通事故が多い場所</h1>
        <p className="mt-1 text-[15px] leading-6 text-ink-soft">警察庁の{lastYear - firstYear + 1}年ぶんの記録から数えました。</p>
      </header>
      <Suspense fallback={<p role="status" className="mx-auto max-w-6xl px-4 py-10">読み込み中…</p>}>
        <AccidentExplorer />
      </Suspense>
      <AboutData />
      <nav aria-label="関連情報" className="mx-auto flex max-w-6xl flex-col items-start px-4 pb-10 font-bold text-forest-strong underline-offset-4">
        <Link className="py-3 underline" href="/accidents/year-end">年末年始の人身事故を地域別の地図で比べる</Link>
        <Link className="py-3 underline" href="/lp/school-route-safety">通学路の危険箇所を、親子で点検する方法</Link>
      </nav>
    </main>
  )
}
