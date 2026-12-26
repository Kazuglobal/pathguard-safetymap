import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"

import { BrandLogo } from "@/components/brand/brand-logo"
import { OperatorLink } from "@/components/layout/site-footer"
import { lpMincho } from "@/components/lp/six/font"
import { Phrases } from "@/components/lp/six/title"
import { LP_SUPPORT, OFUSE_URL, SUPPORT_PATH } from "@/lib/lp-support"
import { publicPageMetadata } from "@/lib/seo"
import s from "./support.module.css"

export const metadata: Metadata = {
  ...publicPageMetadata(SUPPORT_PATH, LP_SUPPORT.metaTitle, LP_SUPPORT.metaDescription),
  // 受け付けを始めるまでは検索に出さない
  ...(OFUSE_URL ? {} : { robots: { index: false, follow: true } }),
}

function SupportButton() {
  if (!OFUSE_URL) return <p className={s.preparing}>{LP_SUPPORT.preparing}</p>
  return (
    <div className={s.action}>
      <a href={OFUSE_URL} target="_blank" rel="noopener noreferrer" className="lp-btn">{LP_SUPPORT.button}</a>
      <p>{LP_SUPPORT.buttonNote}</p>
    </div>
  )
}

/** 運営への応援をお願いするページ。支払いは OFUSE のサイトで行う */
export default function SupportPage() {
  return (
    <div className={`lp-six ${lpMincho.variable}`}>
      <section className={s.hero}>
        <Image src="/images/lp/six/door-home.webp" alt="夕方の玄関。帰ってきた子どもの帽子とランドセル、脱いだばかりの靴" fill priority sizes="100vw" />
        <div className={s.shade} />
        <Link href="/lp" aria-label={LP_SUPPORT.back} className={s.logo}><BrandLogo size="compact" /></Link>
        <div className={`lp-wrap ${s.words}`}>
          <h1 className="lp-title"><Phrases parts={LP_SUPPORT.title} breakAfter={0} /></h1>
          <p>{LP_SUPPORT.lead}</p>
          <SupportButton />
        </div>
      </section>

      <section className={`lp-wrap ${s.uses}`}>
        <h2>{LP_SUPPORT.usesTitle}</h2>
        <p>{LP_SUPPORT.usesLead}</p>
        <dl>
          {LP_SUPPORT.uses.map((use) => (
            <div key={use.title}><dt>{use.title}</dt><dd>{use.body}</dd></div>
          ))}
        </dl>
      </section>

      <section className={s.faq}>
        <div className="lp-wrap">
          <h2>{LP_SUPPORT.faqTitle}</h2>
          <dl>
            {LP_SUPPORT.faq.map((item) => (
              <div key={item.q}><dt>{item.q}</dt><dd>{item.a}</dd></div>
            ))}
          </dl>
          <SupportButton />
        </div>
      </section>

      <footer className={`lp-wrap ${s.footer}`}>
        <Link href="/lp">{LP_SUPPORT.back}</Link>
        <Link href="/contact">お問い合わせ</Link>
        <OperatorLink />
      </footer>
    </div>
  )
}
