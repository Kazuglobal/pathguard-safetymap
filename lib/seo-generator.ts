/**
 * 特集と通学路の安全ニュースの記事メタデータ・構造化データ
 */

import type { SafeMagazineArticle } from "./safe-magazine"
import { BRAND } from "./brand"
import { absoluteUrl, breadcrumbList, OPERATOR_SCHEMA } from "./seo"

export type ArticleSection = "safe-magazine" | "school-route-news"

// 署名から開ける各一覧の編集紹介を、メタデータと構造化データでも参照する。
export function articleEditor(section: ArticleSection) {
  const name = section === "school-route-news" ? BRAND.name : `${BRAND.magazine}編集部`
  const href = `/${section}#editor`
  const url = absoluteUrl(href)
  return {
    name,
    href,
    metadata: { authors: [{ name, url }], creator: name },
    schema: { "@type": "Organization", "@id": url, name, url },
  }
}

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
  section: ArticleSection = "safe-magazine",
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
    author: articleEditor(section).schema,
    publisher: OPERATOR_SCHEMA,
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
