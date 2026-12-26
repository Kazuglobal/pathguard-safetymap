import Link from "next/link"

import { InstagramLink, OperatorLink, SITE_FOOTER_LINKS } from "@/components/layout/site-footer"
import { LpClosing } from "@/components/lp/six/closing"
import { LP_OPEN_APP } from "@/lib/lp-content"
import { LP_SUPPORT, OFUSE_URL, SUPPORT_PATH } from "@/lib/lp-support"

const LP_PUBLIC_CONTENT_LINKS = [
  { href: "/school-route-news", label: "通学路の安全ニュース" },
  { href: "/safe-magazine", label: "SAFE MAGAZINE" },
  { href: "/accidents", label: "街の事故を調べる" },
  { href: "/safety-quest", label: "セーフティクエスト" },
] as const

export function LpCtaFooter() {
  return (
    <>
    <LpClosing />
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
            {OFUSE_URL && (
              <Link href={SUPPORT_PATH} className="inline-flex min-h-11 items-center transition-colors hover:text-white">
                {LP_SUPPORT.link}
              </Link>
            )}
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
