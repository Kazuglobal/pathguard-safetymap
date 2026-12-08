import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { LpAward } from "@/components/lp/lp-award"
import { BRAND } from "@/lib/brand"
import { LP_AWARD } from "@/lib/lp-content"

const title = LP_AWARD.headline.join("")

export const metadata: Metadata = {
  title,
  description: LP_AWARD.body,
  alternates: { canonical: LP_AWARD.articlePath },
  openGraph: {
    title,
    description: LP_AWARD.body,
    type: "article",
    url: LP_AWARD.articlePath,
    siteName: BRAND.name,
    locale: "ja_JP",
    images: [{ url: LP_AWARD.photos[0].src, width: 1400, height: 933, alt: LP_AWARD.photos[0].alt }],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description: LP_AWARD.body,
    images: [LP_AWARD.photos[0].src],
  },
}

export default function JapanAxAwardPage() {
  return (
    <main className="font-lp-body min-h-screen bg-[#F3EFE4] py-10 text-[#2B2723] antialiased md:py-16">
      <div className="mx-auto mb-8 max-w-5xl px-5 md:px-8">
        <Link href="/lp" className="inline-flex items-center gap-2 text-sm font-bold underline underline-offset-4">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          PathGuardianの紹介ページに戻る
        </Link>
      </div>
      <LpAward />
    </main>
  )
}
