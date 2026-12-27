"use client"

import Link from "next/link"

import { BrandLogo } from "@/components/brand/brand-logo"
import { useLpAuthStatus } from "@/components/lp/use-lp-auth-status"
import { LP_LOGIN, LP_OPEN_APP, LP_SIGNUP, LP_SIGNUP_SHORT_LABEL } from "@/lib/lp-content"

const NAV_LINKS = [
  { label: "見え方", href: "#kid" },
  { label: "うちの町", href: "#town" },
  { label: "帰り道", href: "#daylight" },
  { label: "できること", href: "#features" },
  { label: "よくある質問", href: "#faq" },
]

/**
 * 右上のボタン(UIUX改装 項目54): ログイン済みなら「アプリを開く」、まだなら「ログイン」「無料ではじめる」。
 * ログイン状態が分かるまでは、どちらも出さずに同じ大きさの枠だけを出す(あとから入れ替わるチラつきを防ぐ)。
 */
function HeaderActions() {
  const status = useLpAuthStatus()

  if (status === "loading") {
    return <span aria-hidden="true" className="h-11 w-32 rounded-full bg-[#1b2420]/10" data-testid="lp-header-actions-loading" />
  }

  if (status === "authenticated") {
    return (
      <Link
        href={LP_OPEN_APP.href}
        className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full bg-[#cf2129] px-5 text-sm font-bold text-white hover:bg-[#b0171f]"
      >
        {LP_OPEN_APP.label}
      </Link>
    )
  }

  // スマホの幅ではロゴと2つのボタンが入りきらず「ログ/イン」「無料ではじめ/る」と折れていた。
  // 折り返しを禁止し、狭い幅では余白と文字を詰める。360px 未満では登録の表示だけ短くする。
  // 使わない方の表示は display:none なので、読み上げの名前もその幅で見えている文字にそろう(音声操作で見えている名前が通じる)。
  return (
    <>
      <Link
        href={LP_LOGIN.href}
        className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap px-2 text-[13px] font-bold text-[#1b2420] underline-offset-4 hover:underline lg:px-4 lg:text-sm"
      >
        {LP_LOGIN.label}
      </Link>
      <Link
        href={LP_SIGNUP.href}
        className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full bg-[#cf2129] px-4 text-[13px] font-bold text-white hover:bg-[#b0171f] lg:px-5 lg:text-sm"
      >
        <span className="min-[360px]:hidden">{LP_SIGNUP_SHORT_LABEL}</span>
        <span className="hidden min-[360px]:inline">
          {LP_SIGNUP.label}
        </span>
      </Link>
    </>
  )
}

export function LpHeader() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-2.5 md:pt-3.5">
      <div className="pointer-events-auto flex min-h-14 w-full min-w-0 max-w-full flex-wrap items-center justify-between gap-1 rounded-[28px] bg-white pl-3 pr-1.5 leading-normal shadow-[0_8px_30px_rgba(20,53,35,0.16)] sm:gap-2 sm:pl-5 md:w-auto md:gap-8 md:pl-6">
        <Link href="/lp" aria-label="PathGuardian 紹介ページの先頭へ" className="flex items-center">
          <BrandLogo size="compact" />
        </Link>

        <nav aria-label="紹介ページの中の移動" className="hidden items-center gap-3 whitespace-nowrap md:flex lg:gap-6">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 items-center text-[13px] font-bold text-[#1b2420] underline-offset-4 hover:underline lg:text-sm"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <HeaderActions />
        </div>
      </div>
    </header>
  )
}
