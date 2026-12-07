/**
 * SEO Generator for SAFE MAGAZINE
 * 記事のSEOメタデータ、構造化データを生成
 */

import type { SafeMagazineArticle } from "./safe-magazine"
import { BRAND } from "./brand"
import { absoluteUrl } from "./seo"

interface ArticleSchema {
  "@context": string
  "@type": string
  headline: string
  description: string
  image?: string
  datePublished: string
  author: {
    "@type": string
    name: string
  }
  publisher: {
    "@type": string
    name: string
    logo: {
      "@type": string
      url: string
    }
  }
  mainEntityOfPage: {
    "@type": string
    "@id": string
  }
}

const LOGO_URL = absoluteUrl("/icon-512.png")

/**
 * SEO最適化されたタイトルを生成
 */
export function generateSEOTitle(article: SafeMagazineArticle): string {
  const maxLength = 60
  const suffix = " | SAFE MAGAZINE"
  const availableLength = maxLength - suffix.length

  let title = article.title
  if (title.length > availableLength) {
    title = title.substring(0, availableLength - 3) + "..."
  }

  return title + suffix
}

/**
 * SEO最適化されたメタディスクリプションを生成
 */
export function generateMetaDescription(article: SafeMagazineArticle): string {
  const maxLength = 160
  let description = article.excerpt

  if (description.length > maxLength) {
    description = description.substring(0, maxLength - 3) + "..."
  }

  return description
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
export function generateArticleSchema(article: SafeMagazineArticle): ArticleSchema {
  const articleUrl = absoluteUrl("/safe-magazine/" + article.slug)

  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    description: article.excerpt,
    image: article.thumbnailUrl ? absoluteUrl(article.thumbnailUrl) : undefined,
    datePublished: article.publishedDate,
    author: {
      "@type": "Organization",
      name: "SAFE MAGAZINE編集部"
    },
    publisher: {
      "@type": "Organization",
      name: BRAND.name,
      logo: {
        "@type": "ImageObject",
        url: LOGO_URL
      }
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": articleUrl
    }
  }
}
