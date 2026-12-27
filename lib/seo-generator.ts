/**
 * 特集と通学路の安全ニュースの記事メタデータ・構造化データ
 */

import type { SafeMagazineArticle } from "./safe-magazine"
import { BRAND } from "./brand"
import { absoluteUrl, breadcrumbList } from "./seo"

const LOGO_URL = absoluteUrl("/icon-512.png")

/**
 * SEO最適化されたタイトルを生成
 */
export function generateSEOTitle(article: SafeMagazineArticle): string {
  return `${article.title} | ${BRAND.magazine}`
}

/**
 * SEO最適化されたメタディスクリプションを生成
 */
export function generateMetaDescription(article: SafeMagazineArticle): string {
  return article.excerpt
}

/**
 * 記事からキーワードを抽出
 */
export function extractKeywords(article: SafeMagazineArticle): string[] {
  const baseKeywords = ["通学路", "安全", "子ども", "SAFE MAGAZINE"]
  const categoryKeywords: Record<string, string[]> = {
    "accident-news": ["事故", "交通事故", "通学路事故", "小学生"],
    "danger-ranking": ["危険", "統計", "リスク", "危険箇所"],
    "volunteer-activity": ["見守り", "ボランティア", "地域安全", "防犯"],
    "safety-tips": ["安全対策", "防犯", "安全教育"],
    "policy-update": ["施策", "制度", "行政"]
  }

  return [
    ...baseKeywords,
    ...(categoryKeywords[article.category] || []),
    ...article.tags.slice(0, 5)
  ]
}

/**
 * Article構造化データを生成
 */
export function generateArticleSchema(
  article: Pick<SafeMagazineArticle, "slug" | "title" | "excerpt" | "thumbnailUrl" | "publishedDate" | "categoryLabel" | "sources">,
  section: "safe-magazine" | "school-route-news" = "safe-magazine",
) {
  const news = section === "school-route-news"
  const path = `/${section}/${article.slug}`
  const articleUrl = absoluteUrl(path)

  return {
    "@context": "https://schema.org",
    "@type": news ? "NewsArticle" : "Article",
    "@id": `${articleUrl}#article`,
    url: articleUrl,
    inLanguage: "ja-JP",
    articleSection: article.categoryLabel,
    citation: article.sources,
    headline: article.title,
    description: article.excerpt,
    image: article.thumbnailUrl ? absoluteUrl(article.thumbnailUrl) : undefined,
    datePublished: article.publishedDate,
    author: {
      "@type": "Organization",
      name: news ? BRAND.name : `${BRAND.magazine}編集部`,
    },
    publisher: {
      "@type": "Organization",
      "@id": absoluteUrl("/#organization"),
      name: BRAND.name,
      url: absoluteUrl("/lp"),
      logo: {
        "@type": "ImageObject",
        url: LOGO_URL
      }
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": articleUrl,
      isPartOf: { "@id": absoluteUrl("/#website") },
      breadcrumb: breadcrumbList([
        { name: news ? BRAND.news : BRAND.magazine, path: `/${section}` },
        { name: article.title, path },
      ]),
    }
  }
}
