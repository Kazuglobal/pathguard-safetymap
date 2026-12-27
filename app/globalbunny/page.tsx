import Image from "next/image"
import Link from "next/link"
import { ArrowRight, ArrowUpRight, Mail, MapPinned, Server, ShieldCheck } from "lucide-react"

import { BrandLogo } from "@/components/brand/brand-logo"
import { SiteFooter } from "@/components/layout/site-footer"
import { BRAND } from "@/lib/brand"
import { LP_AWARD } from "@/lib/lp-content"
import { LP_SUPPORT } from "@/lib/lp-support"
import { absoluteUrl, breadcrumbList, jsonLdString, OPERATOR_SCHEMA, publicPageMetadata } from "@/lib/seo"
import styles from "./page.module.css"

const { operator } = BRAND
const title = `${operator.name}の団体紹介`
const description = `${operator.name}は${operator.location}を拠点に活動する${operator.type}です。子どもたちの体験学習と、無料の通学路みまもりアプリ${BRAND.name}の運営に取り組んでいます。`

export const metadata = publicPageMetadata(operator.detailsHref, title, description)

const schema = {
  "@context": "https://schema.org",
  "@type": "AboutPage",
  name: title,
  description,
  url: OPERATOR_SCHEMA.url,
  isPartOf: { "@id": absoluteUrl("/#website") },
  breadcrumb: breadcrumbList([{ name: title, path: operator.detailsHref }]),
  mainEntity: {
    ...OPERATOR_SCHEMA,
    address: operator.location,
    contactPoint: { "@type": "ContactPoint", url: absoluteUrl("/contact") },
    award: LP_AWARD.schemaText,
  },
}

const activities = [
  {
    date: LP_AWARD.date,
    label: "2026年11月",
    title: LP_AWARD.awardName,
    text: `通学路の危険を地図で共有する${BRAND.name}が、${LP_AWARD.prize}を受賞しました。`,
    url: "https://japanax.jp/memorial",
    source: "主催者の受賞者一覧",
  },
  {
    date: "2024-12",
    label: "2024年12月",
    title: "スマートシティと冬休み",
    text: "地域の団体や企業が子どもたちに向けて体験プログラムを開く、冬休みのイベントに参加しました。",
    url: "https://www.udck.jp/reports/wZ1LUzhl",
    source: "主催者の開催レポート",
  },
  {
    date: "2023-07-28",
    label: "2023年7月",
    title: "EGG DROP CHALLENGE",
    text: "T-KIDSと科学教室を共催しました。約8メートルの高さから落とす卵を、紙やテープでどう守るか。東京大学大学院の留学生と子どもたちがチームで挑む実験です。",
    url: "https://www.kashiwanoha-navi.jp/events/event/event-2268/",
    source: "科学教室の開催案内",
  },
  {
    date: "2022",
    label: "2022年",
    title: "ハツメイノハ",
    text: `ビジネスアイデアコンテスト「ハツメイノハ」で、${operator.name}がファイナリストに選ばれました。`,
    url: "https://www.kashiwanoha-smartcity.com/info/movie/16/",
    source: "ファイナリストの紹介動画",
  },
]

function Profile() {
  return (
    <section id="profile" aria-labelledby="profile-title" className={`${styles.wrap} ${styles.split}`}>
      <div>
        <h2 id="profile-title" className={styles.heading}>団体概要</h2>
        <p className="mt-5 max-w-sm">
          「どうしたら卵を落としても割れない？」「この角から車は見えるかな？」
          私たちは、子どもたちが身近な疑問を自分で確かめ、暮らしに生かす力を育みます。
        </p>
      </div>
      <dl className={styles.profile}>
        <div><dt>団体名</dt><dd>{operator.name}</dd></div>
        <div><dt>団体区分</dt><dd>{operator.type}（複数名で運営）</dd></div>
        <div><dt>代表者</dt><dd>{operator.representative}</dd></div>
        <div><dt>所在地</dt><dd>{operator.location}</dd></div>
        <div>
          <dt>連絡先</dt>
          <dd>
            <Link className={styles.textLink} href="/contact">
              お問い合わせフォーム <ArrowRight size={17} aria-hidden />
            </Link>
          </dd>
        </div>
      </dl>
    </section>
  )
}

const useIcons = { 地図: MapPinned, 写真と投稿の確認: ShieldCheck, サイトの運営: Server }

function Project() {
  return (
    <section id="project" aria-labelledby="project-title" className={styles.project}>
      <div className={`${styles.wrap} ${styles.split}`}>
        <div>
          <p className={styles.eyebrow}>運営プロジェクト</p>
          <h2 id="project-title" className="mt-3 text-3xl font-black tracking-tight md:text-4xl">{BRAND.name}</h2>
          <p className="mt-5">
            {BRAND.name}は、{operator.name}が運営する無料の{BRAND.descriptor}です。
            見通しの悪い交差点や歩道の狭い場所など、親子で歩いて気づいた危険を地図に記録し、地域で共有できます。
          </p>
          <Link href="/lp" className={`${styles.button} mt-6`}>
            {BRAND.name}を詳しく見る <ArrowRight size={18} aria-hidden />
          </Link>
        </div>
        <div>
          <h3 className="text-xl font-bold">ご支援の使いみち</h3>
          <p className="mt-2">すべての機能を無料で提供し続けるため、運営に必要な費用に充てます。</p>
          <ul className="mt-6 space-y-5">
            {LP_SUPPORT.uses.map(({ title, body }) => {
              const Icon = useIcons[title]
              return (
                <li key={title} className="flex items-start gap-4">
                  <span className={styles.icon}><Icon size={21} aria-hidden /></span>
                  <div>
                    <h4 className="font-bold">{title}</h4>
                    <p className="text-sm leading-6">{body}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </section>
  )
}

function History() {
  const photo = LP_AWARD.photos[0]
  return (
    <section id="history" aria-labelledby="history-title" className={`${styles.wrap} ${styles.split}`}>
      <div>
        <h2 id="history-title" className={styles.heading}>活動実績</h2>
        <figure className="mt-7 max-w-md">
          <Image src={photo.src} alt={photo.alt} width={1400} height={933} className="w-full rounded-2xl" />
          <figcaption className="mt-3 text-sm">
            {LP_AWARD.awardName} 表彰式
            <div>
              <Link className={styles.textLink} href={LP_AWARD.articlePath}>
                {LP_AWARD.prize}の受賞記事 <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          </figcaption>
        </figure>
      </div>
      <ol className={styles.timeline}>
        {activities.map(activity => (
          <li key={activity.date}>
            <time dateTime={activity.date}>{activity.label}</time>
            <h3 className="mt-1 text-lg font-bold sm:text-xl">{activity.title}</h3>
            <p className="mt-2">{activity.text}</p>
            <a className={styles.textLink} href={activity.url}>
              {activity.source} <ArrowUpRight size={16} aria-hidden />
            </a>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default function GlobalbunnyPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema) }} />
      <div className={styles.page}>
        <header className={styles.masthead}>
          <div className={`${styles.wrap} ${styles.headerInner}`}>
            <Link href="/lp" aria-label="PathGuardianのサービス紹介"><BrandLogo size="sm" showDescriptor /></Link>
            <nav aria-label="団体紹介" className="flex justify-between text-sm font-bold md:gap-8">
              <a href="#profile">団体概要</a>
              <a href="#project">運営プロジェクト</a>
              <a href="#history">活動実績</a>
            </nav>
            <Link href="/contact" className={styles.button}><Mail size={17} aria-hidden />お問い合わせ</Link>
            <span className="hidden print:inline">{OPERATOR_SCHEMA.url}</span>
          </div>
        </header>
        <main>
          <div className={styles.hero}>
            <div className={`${styles.wrap} ${styles.heroInner}`}>
              <div>
                <p className={styles.eyebrow}>{BRAND.name}の運営団体</p>
                <h1>{operator.name}</h1>
                <p className={styles.lead}>
                  {operator.location}を拠点に活動する{operator.type}です。
                  留学生との科学実験や、親子で通学路の危険を見つける地図づくりを通じて、子どもたちが自分で考え、試す機会をつくっています。
                </p>
              </div>
              <Image src="/images/globalbunny/map.webp" alt="" width={1200} height={800} fetchPriority="high" loading="eager" />
            </div>
          </div>
          <Profile />
          <Project />
          <History />
        </main>
      </div>
      <SiteFooter />
    </>
  )
}
