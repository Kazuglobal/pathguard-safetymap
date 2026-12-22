"use client"

import { useState } from "react"
import Link from "next/link"
import Image from "next/image"

import { InstagramLink, OperatorLink, SITE_FOOTER_LINKS } from "@/components/layout/site-footer"
import { useLpAuthStatus } from "@/components/lp/use-lp-auth-status"
import { LP_CTA, LP_OPEN_APP } from "@/lib/lp-content"
import { LP_TONIGHT } from "@/lib/lp-experience"

const TEXT_BUTTON_CLASS = "inline-flex min-h-11 items-center px-2 font-bold text-white underline underline-offset-[6px]"

/** ログイン済みの人には「無料ではじめる」ではなく、ヘッダーと同じ「アプリを開く」を出す */
function CtaButtons() {
  const status = useLpAuthStatus()
  if (status === "loading") return <span aria-hidden="true" className="h-[54px] w-56 rounded-full bg-white/10" />
  if (status === "authenticated") {
    return (
      <Link href={LP_OPEN_APP.href} className="lp-btn">
        {LP_OPEN_APP.label}
      </Link>
    )
  }
  return (
    <>
      <Link href={LP_CTA.primary.href} className="lp-btn">
        {LP_CTA.primary.label}
      </Link>
      <Link
        href={LP_CTA.secondary.href}
        className={TEXT_BUTTON_CLASS}
      >
        {LP_CTA.secondary.label}
      </Link>
    </>
  )
}

const LP_PUBLIC_CONTENT_LINKS = [
  { href: "/school-route-news", label: "通学路の安全ニュース" },
  { href: "/safe-magazine", label: "SAFE MAGAZINE" },
  { href: "/accidents", label: "街の事故を調べる" },
  { href: "/safety-quest", label: "セーフティクエスト" },
] as const

/** 親子で話すきっかけの質問を1つ見せて、登録へつなぐ */
function Tonight() {
  const [index, setIndex] = useState(0)
  return (
    <section className="relative flex min-h-[100svh] items-end overflow-hidden bg-[#20140b] text-white">
      <Image src="/images/lp/six/family-map.webp" alt="夜の食卓で、親子が通学路の地図を見ながら話している" fill sizes="100vw" loading="lazy" className="object-cover object-[62%_30%]" />
      <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(24,12,4,0.94),rgba(24,12,4,0.62)_38%,rgba(24,12,4,0.05)_78%)]" />
      <div className="lp-wrap relative pb-12 pt-[46svh] md:pb-20">
        <h2 className="text-xl font-bold md:text-2xl">{LP_TONIGHT.lead}</h2>
        <p aria-live="polite" className="lp-title mb-6 mt-3 min-h-[2.72em] max-w-[15em]">{LP_TONIGHT.questions[index]}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <CtaButtons />
          <button type="button" className={TEXT_BUTTON_CLASS} onClick={() => setIndex((index + 1) % LP_TONIGHT.questions.length)}>
            {LP_TONIGHT.next}
          </button>
        </div>
      </div>
    </section>
  )
}

export function LpCtaFooter() {
  return (
    <>
    <Tonight />
    <footer className="bg-[#1b2420]">
      {/* フッター(アプリの共通フッターと同じリンク・公式 Instagram・運営者の表記。UIUX改装 項目4・32・41) */}
      <div className="leading-normal">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-5 py-10 md:flex-row md:flex-wrap md:justify-between md:px-8">
          <p className="text-sm font-bold text-white/85">
            PathGuardian
          </p>
          <nav aria-label="サイトの情報" className="flex flex-wrap items-center justify-center gap-x-6 text-sm text-white/75">
            {LP_PUBLIC_CONTENT_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="inline-flex min-h-11 items-center transition-colors hover:text-white">
                {link.label}
              </Link>
            ))}
            {SITE_FOOTER_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="inline-flex min-h-11 items-center transition-colors hover:text-white">
                {link.label}
              </Link>
            ))}
            <Link href={LP_OPEN_APP.href} className="inline-flex min-h-11 items-center transition-colors hover:text-white">
              {LP_OPEN_APP.label}
            </Link>
            <InstagramLink className="transition-colors hover:text-white" />
          </nav>
          <div className="text-center text-xs text-white/70 md:text-right">
            <p>
              <OperatorLink className="transition-colors hover:text-white" />
            </p>
            {/* 年はサーバーとブラウザで年明けにずれることがあるので、食い違いを警告しない */}
            <p className="mt-1" suppressHydrationWarning>© {new Date().getFullYear()} PathGuardian</p>
          </div>
        </div>
      </div>
    </footer>
    </>
  )
}
