import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { BrandLogo } from '@/components/brand/brand-logo'
import { YearEndMap } from '@/components/accidents/year-end-map'
import { publicPageMetadata } from '@/lib/seo'

export const metadata = publicPageMetadata(
  '/accidents/year-end',
  '年末年始の人身事故マップ｜地域別の増減を比較',
  '警察庁の交通事故統計から、年末年始の人身事故が通常期と比べてどれだけ増減したかを47都道府県の地図で比較できます。'
)

export default function Page() {
  return (
    <div className="bg-[#f8f8f3] text-[#193839]">
      <header className="mx-auto flex max-w-[1320px] items-center justify-between gap-2 px-4 py-2 sm:px-8">
        <Link className="flex min-h-11 items-center" href="/landing" aria-label="PathGuardian のホーム">
          <BrandLogo size="compact" />
        </Link>
        <Link href="/accidents" className="flex min-h-11 items-center gap-1.5 text-sm font-bold hover:underline">
          <ArrowLeft size={16} aria-hidden /> 事故多発地点を調べる
        </Link>
      </header>
      <YearEndMap />
    </div>
  )
}
