/**
 * 検索エンジン向けの決まり(robots・サイトマップ・構造化データ・ねらう言葉)を1か所にまとめる。
 * 構造化データに書くことは、画面に見えている内容と同じにする(見えない文を検索向けに足さない)。
 */

import { PROTECTED_PREFIXES } from "./auth/protected-paths"
import { BRAND } from "./brand"
import { OFUSE_URL, SUPPORT_PATH } from "./lp-support"
import type { Metadata } from "next"

/** 公開URLの基点。本番は NEXT_PUBLIC_SITE_URL(CI で https://path-guardian.com を渡す) */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || BRAND.siteUrl).replace(/\/+$/, "")

export function absoluteUrl(path: string): string {
  return new URL(path, `${SITE_URL}/`).href
}

/** 団体紹介、サービス、記事で同じ運営団体を参照する。 */
export const OPERATOR_SCHEMA = {
  "@type": "Organization",
  "@id": absoluteUrl("/#organization"),
  name: BRAND.operator.name,
  url: absoluteUrl(BRAND.operator.detailsHref),
} as const

export function breadcrumbList(pages: readonly { name: string; path: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [{ name: BRAND.name, path: "/lp" }, ...pages].map(({ name, path }, index) => ({
      "@type": "ListItem", position: index + 1, name, item: absoluteUrl(path),
    })),
  }
}

export const DEFAULT_SHARE_IMAGE = "/images/lp/og-share.png"

/** 本文に掲載した図を構造化データ・共有カード・サイトマップでも参照する。 */
export const MAP_FIGURES = {
  "/accidents": {
    url: "/images/lp/traffic-accidents-japan-2019-2025.png", width: 1440, height: 1440,
    alt: "2019〜2025年の平日朝・午後の全国の人身事故の分布。首都圏や京阪神などに件数の多い区画が集まっている。",
  },
  "/lp/school-route-safety": {
    url: "/images/lp/school-route-example.png", width: 1600, height: 840,
    alt: "架空の通学路。旗の集合場所から①公園の角を曲がり、②駐車場の出入口を通って学校へ向かう。",
  },
}

const figures = new Map(Object.entries(MAP_FIGURES))

export function primaryImageOfPage(path: keyof typeof MAP_FIGURES) {
  const { url, width, height, alt } = MAP_FIGURES[path]
  return { "@type": "ImageObject", url: absoluteUrl(url), contentUrl: absoluteUrl(url), width, height, caption: alt }
}

export function publicPageMetadata(path: string, title: string, description: string): Metadata {
  const shareTitle = `${title} | ${BRAND.name}`
  const figure = figures.get(path)
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: shareTitle,
      description,
      url: path,
      type: "website",
      siteName: BRAND.name,
      locale: "ja_JP",
      images: [figure ?? { url: DEFAULT_SHARE_IMAGE, alt: BRAND.name }],
    },
    twitter: {
      card: "summary_large_image",
      title: shareTitle,
      description,
      images: [figure ? { url: figure.url, alt: figure.alt } : DEFAULT_SHARE_IMAGE],
    },
  }
}

/** 紹介ページでねらう言葉(タイトル・説明・FAQ の見えている文に入れる) */
export const SEO_KEYWORDS = [
  "通学路",
  "通学路 危険",
  "通学路 キケン",
  "通学路 危険箇所",
  "通学路 安全マップ",
  "通学路 見守り",
  "通学路 事故",
  "ヒヤリハット",
  "不審者情報",
  "ハザードマップ",
  "交通事故 多い場所",
  "見守りアプリ 無料",
  "JAPAN AX Player AWARD 2026",
  "LINEスクール特別賞",
] as const

/** 公開ページの描画に必要な公開読み取り専用APIは許可し、それ以外の /api/ は robots.txt でブロックする */
export const ROBOTS_ALLOW = [
  "/",
  "/api/local-safety-alerts",
  "/api/safety-quest/",
] as const

/** ログインが要る画面(lib/auth/protected-paths.ts と同じ一覧)・管理・API・認証の途中の画面は検索に出さない */
export const ROBOTS_DISALLOW = [
  ...PROTECTED_PREFIXES,
  "/api/",
  "/auth",
  "/monitoring",
  "/access-denied",
  "/forgot-password",
  "/reset-password",
] as const

export interface StaticSitemapPage {
  path: string
  image?: string
  lastModified?: string
  changeFrequency: "daily" | "weekly" | "monthly" | "yearly"
  priority: number
}

export const SCHOOL_ROUTE_WORKSHEET_PATH = "/data/lp/school-route-map-worksheet.pdf"

// 内容を改訂した日だけ変更する。ビルド日を更新日として送信しない。
export const SCHOOL_ROUTE_GUIDE_UPDATED = "2026-12-30"
export const ACCIDENT_MAP_UPDATED = "2026-12-29"
export const ACCIDENT_REPORT_UPDATED = "2026-12-30"

/** ログインなしで見られる、検索に出したいページ */
export const STATIC_SITEMAP_PAGES: readonly StaticSitemapPage[] = [
  { path: "/lp", changeFrequency: "weekly", priority: 1 },
  { path: "/lp/school-route-safety", image: MAP_FIGURES["/lp/school-route-safety"].url, lastModified: SCHOOL_ROUTE_GUIDE_UPDATED, changeFrequency: "monthly", priority: 0.9 },
  // ガイドの改訂日とは別に、用紙の内容を変更した日を記載する。
  { path: SCHOOL_ROUTE_WORKSHEET_PATH, lastModified: "2026-12-30", changeFrequency: "yearly", priority: 0.5 },
  { path: "/school-route-news", changeFrequency: "daily", priority: 0.9 },
  { path: "/safe-magazine", changeFrequency: "weekly", priority: 0.8 },
  { path: "/landing", changeFrequency: "daily", priority: 0.7 },
  { path: "/accidents", image: MAP_FIGURES["/accidents"].url, lastModified: ACCIDENT_MAP_UPDATED, changeFrequency: "monthly", priority: 0.7 },
  { path: "/accidents/prefectures", lastModified: ACCIDENT_REPORT_UPDATED, changeFrequency: "yearly", priority: 0.7 },
  { path: "/accidents/replay", changeFrequency: "monthly", priority: 0.7 },
  { path: "/safety-quest", changeFrequency: "monthly", priority: 0.6 },
  { path: "/safety-quest/adventure", changeFrequency: "monthly", priority: 0.6 },
  { path: BRAND.operator.detailsHref, changeFrequency: "monthly", priority: 0.5 },
  { path: "/contact", changeFrequency: "yearly", priority: 0.3 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.2 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.2 },
  // 応援の受け付けを始めたら載せる
  ...(OFUSE_URL ? [{ path: SUPPORT_PATH, changeFrequency: "yearly", priority: 0.3 } as const] : []),
]

export interface FaqEntry {
  q: string
  a: string
}

/** 紹介ページの構造化データ(WebSite・運営・ウェブアプリ・よくある質問) */
export function buildLpJsonLd(input: {
  description: string
  faq: readonly FaqEntry[]
  features: readonly string[]
  /** 受賞歴(画面の受賞の節と同じ文)。schema.org の award に入れる */
  awards?: readonly string[]
}) {
  const award = input.awards && input.awards.length > 0 ? { award: [...input.awards] } : {}
  const site = {
    "@type": "WebSite", "@id": absoluteUrl("/#website"), url: absoluteUrl("/lp"),
    name: BRAND.name, alternateName: BRAND.reading, inLanguage: "ja-JP",
    publisher: { "@id": OPERATOR_SCHEMA["@id"] },
    about: { "@id": absoluteUrl("/lp#app") },
  }
  const organization = { ...OPERATOR_SCHEMA, ...award }
  const application = {
    "@type": "WebApplication",
    "@id": absoluteUrl("/lp#app"),
    name: BRAND.name,
    alternateName: BRAND.reading,
    url: absoluteUrl("/lp"),
    image: absoluteUrl("/icon-512.png"),
    sameAs: [BRAND.instagram.url],
    description: input.description,
    applicationCategory: "LifestyleApplication",
    operatingSystem: "Web(スマートフォン・タブレット・パソコンのブラウザ)",
    inLanguage: "ja-JP",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "JPY" },
    featureList: input.features,
    ...award,
    publisher: { "@id": OPERATOR_SCHEMA["@id"] },
  }
  const faq = {
    "@type": "FAQPage",
    "@id": absoluteUrl("/lp#faq"),
    isPartOf: { "@id": site["@id"] },
    about: { "@id": application["@id"] },
    mainEntity: input.faq.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  }
  return { "@context": "https://schema.org", "@graph": [site, organization, application, faq] }
}

/** JSON-LD を <script> に安全に埋める(</script> で閉じられないよう < を逃がす) */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c")
}
