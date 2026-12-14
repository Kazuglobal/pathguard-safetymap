"use client"

import Link from "next/link"
import { motion } from "framer-motion"

import { BrandLogo } from "@/components/brand/brand-logo"
import { useLpAuthStatus } from "@/components/lp/use-lp-auth-status"
import { LP_LOGIN, LP_OPEN_APP, LP_SIGNUP, LP_SIGNUP_SHORT_LABEL } from "@/lib/lp-content"

const NAV_LINKS = [
  { label: "体験", href: "#problem" },
  { label: "機能", href: "#features" },
  { label: "動画", href: "#video" },
  { label: "はじめかた", href: "#how" },
  { label: "よくある質問", href: "#faq" },
]

/**
 * 右上のボタン(UIUX改装 項目54): ログイン済みなら「アプリを開く」、まだなら「ログイン」「無料ではじめる」。
 * ログイン状態が分かるまでは、どちらも出さずに同じ大きさの枠だけを出す(あとから入れ替わるチラつきを防ぐ)。
 */
function HeaderActions() {
  const status = useLpAuthStatus()

  if (status === "loading") {
    return <span aria-hidden="true" className="h-10 w-32 rounded-md bg-[#2B2723]/10" data-testid="lp-header-actions-loading" />
  }

  if (status === "authenticated") {
    return (
      <Link
        href={LP_OPEN_APP.href}
        className="whitespace-nowrap rounded-md bg-[#28241f] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#49433b]"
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
        className="shrink-0 whitespace-nowrap px-2 py-2.5 text-xs font-bold text-[#28241f] underline-offset-4 hover:underline lg:px-5 lg:text-sm"
      >
        {LP_LOGIN.label}
      </Link>
      <Link
        href={LP_SIGNUP.href}
        className="shrink-0 whitespace-nowrap rounded-md bg-[#28241f] px-3.5 py-2.5 text-[13px] font-bold text-white hover:bg-[#49433b] lg:px-5 lg:text-sm"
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
    <motion.header
      initial={{ y: -72, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-x-0 top-0 z-50 border-b border-[#dedad0] bg-[#faf8f2]"
    >
      <div className="mx-auto flex h-16 max-w-[1590px] items-center justify-between gap-2 px-4 min-[375px]:px-6 md:h-[76px] md:px-[3.5vw] min-[1051px]:px-[min(5vw,80px)]">
        <Link href="/lp" aria-label="PathGuardian 紹介ページの先頭へ" className="flex items-center">
          <BrandLogo size="compact" />
        </Link>

        <nav aria-label="紹介ページの中の移動" className="hidden items-center gap-4 whitespace-nowrap md:flex lg:gap-8">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-[13px] font-bold text-[#49433b] underline-offset-4 hover:underline lg:text-sm"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <HeaderActions />
        </div>
      </div>
    </motion.header>
  )
}
