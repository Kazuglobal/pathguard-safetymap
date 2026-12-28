import type { Metadata } from "next"
import { DEFAULT_SHARE_IMAGE, absoluteUrl, jsonLdString } from "@/lib/seo"
import { notFound } from "next/navigation"
import { BRAND } from "@/lib/brand"

import { getArticleBySlug } from "@/lib/safe-magazine"
import {
  articleEditor,
  generateSEOTitle,
  generateMetaDescription,
  extractKeywords,
  generateArticleSchema
} from "@/lib/seo-generator"
import { ArticleContent } from "./ArticleContent"

interface PageProps {
  params: Promise<{
    slug: string
  }>
}

// SEOメタデータを生成
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const article = getArticleBySlug(slug)

  if (!article) {
    return {
      title: "記事が見つかりません | SAFE MAGAZINE",
      description: "お探しの記事は見つかりませんでした。",
      robots: { index: false },
    }
  }

  const title = generateSEOTitle(article)
  const description = generateMetaDescription(article)
  const keywords = extractKeywords(article)
  const articleUrl = absoluteUrl(`/safe-magazine/${article.slug}`)
  const imageUrl = absoluteUrl(article.thumbnailUrl || DEFAULT_SHARE_IMAGE)
  const editor = articleEditor("safe-magazine")

  return {
    title: { absolute: title },
    description,
    keywords: keywords.join(", "),
    ...editor.metadata,
    openGraph: {
      title,
      description,
      url: articleUrl,
      siteName: BRAND.name,
      images: [
        {
          url: imageUrl,
          alt: article.thumbnailUrl ? article.title : BRAND.name
        }
      ],
      locale: "ja_JP",
      type: "article",
      publishedTime: article.publishedDate,
      authors: [editor.name],
      tags: article.tags
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [imageUrl]
    },
    alternates: {
      canonical: articleUrl
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1
      }
    }
  }
}

export default async function ArticleDetailPage({ params }: PageProps) {
  const { slug } = await params
  const article = getArticleBySlug(slug)

  if (!article) {
    notFound()
  }

  // 構造化データを生成
  const structuredData = generateArticleSchema(article)

  return (
    <>
      {/* 構造化データ（JSON-LD）をSSR HTMLに直接出力する */}
      <script
        id="structured-data"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdString(structuredData)
        }}
      />

      <ArticleContent article={article} />
    </>
  )
}
