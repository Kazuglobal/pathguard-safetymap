import { BRAND } from "@/lib/brand"
import { publicPageMetadata } from "@/lib/seo"
import { articleEditor } from "@/lib/seo-generator"

const DESCRIPTION =
  "通学路の交通安全・防犯対策・ヒヤリハット事例・子どもと学ぶ安全習慣をわかりやすくまとめた特集記事一覧です。"

export const metadata = {
  ...publicPageMetadata("/safe-magazine", `通学路の交通安全・防犯特集 | ${BRAND.magazine}`, DESCRIPTION),
  ...articleEditor("safe-magazine").metadata,
}

import { ArticleCollectionSchema } from "@/components/article-collection-schema"
import { ArticleEditor } from "@/components/article-editor"
import { MagazineTopics } from "@/components/safe-magazine/topics"
import { SchoolRouteGuideLink } from "@/components/school-route-guide-link"
import Link from "next/link"
import { EditorialCover } from "@/components/editorial-cover"
import { ArrowLeft, AlertTriangle, BarChart2, Users, Shield, FileText, Clock, Tag } from "lucide-react"
import { getAllArticles, CATEGORIES, formatDate, type CategoryKey } from "@/lib/safe-magazine"

const CATEGORY_ICONS = {
  "AlertTriangle": AlertTriangle,
  "BarChart2": BarChart2,
  "Users": Users,
  "Shield": Shield,
  "FileText": FileText,
}

export default function SafeMagazinePage() {
  const articles = getAllArticles()
  const leadArticle = articles.find((article) => article.thumbnailUrl)

  return (
    <div className="min-h-screen bg-gray-50">
      <ArticleCollectionSchema path="/safe-magazine" description={DESCRIPTION} />
      {/* ヘッダー */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <div className="flex items-center gap-3">
            <Link
              href="/landing"
              aria-label="ホームへ戻る"
              className="flex items-center justify-center w-10 h-10 rounded-full hover:bg-gray-100 transition-colors"
            >
              <ArrowLeft className="w-5 h-5 text-gray-600" />
            </Link>
            <h1>
              <span className="block text-xl font-bold text-gray-900">{BRAND.magazine}</span>
              <span className="block text-sm text-gray-600">通学路の安全に関する特集記事</span>
            </h1>
          </div>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="max-w-4xl mx-auto px-4 py-6">
        <p className="mb-4 text-sm leading-7 text-gray-700">
          通学路の交通事故や声かけの統計、親子でできる防犯対策、地域の見守り活動をテーマ別に紹介します。
          最近の出来事は<Link className="font-bold text-emerald-800 underline underline-offset-4" prefetch={false} href="/school-route-news">{BRAND.news}</Link>で確認できます。
          地元で事故の多い場所は<a className="font-bold text-emerald-800 underline underline-offset-4" href="/accidents">交通事故マップ</a>で、
          時間帯ごとの件数は<a className="font-bold text-emerald-800 underline underline-offset-4" href="/accidents/prefectures">都道府県別の交通事故統計</a>で調べられます。
        </p>
        <SchoolRouteGuideLink />
        <MagazineTopics
          topics={Object.entries(CATEGORIES).filter(([key]) => articles.some(article => article.category === key)).map(([key, category]) => {
            const Icon = CATEGORY_ICONS[category.icon as keyof typeof CATEGORY_ICONS]
            return { id: key, label: category.label, icon: Icon && <Icon aria-hidden="true" className="size-4" /> }
          })}
          cards={articles.map((article) => {
            const category = CATEGORIES[article.category as CategoryKey]
            const IconComponent = category ? CATEGORY_ICONS[category.icon as keyof typeof CATEGORY_ICONS] : null

            const card = (
              <Link
                prefetch={false}
                href={`/safe-magazine/${article.slug}`}
                className="block bg-white rounded-xl border border-gray-100 overflow-hidden hover:shadow-md transition-shadow"
              >
                <div className="flex flex-col md:flex-row">
                  {/* サムネイル画像 */}
                  {article.thumbnailUrl && (
                    <div className="relative w-full md:w-48 h-32 md:h-auto flex-shrink-0">
                      <EditorialCover
                        src={article.thumbnailUrl}
                        alt={article.title}
                        priority={article === leadArticle}
                      />
                    </div>
                  )}

                  <div className="flex-1">
                    <div className="p-5">
                      {/* カテゴリーバッジと日付 */}
                      <div className="flex items-center justify-between mb-3">
                        <div
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium text-white"
                          style={{ backgroundColor: article.categoryColor }}
                        >
                          {IconComponent && <IconComponent className="w-3.5 h-3.5" />}
                          {article.categoryLabel}
                        </div>
                        <div className="flex items-center gap-1 text-xs text-gray-500">
                          <Clock className="w-3.5 h-3.5" />
                          <time dateTime={article.publishedDate}>{formatDate(article.publishedDate)}</time>
                        </div>
                      </div>

                      {/* タイトル */}
                      <h2 className="text-lg font-bold text-gray-900 leading-tight mb-2">
                        {article.title}
                      </h2>

                      {/* 概要 */}
                      <p className="text-sm text-gray-600 line-clamp-2 leading-relaxed mb-3">
                        {article.excerpt}
                      </p>

                      {/* タグ */}
                      <div className="flex items-center gap-2 flex-wrap">
                        {article.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="flex items-center gap-1 px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded"
                          >
                            <Tag className="w-3 h-3" />
                            {tag}
                          </span>
                        ))}
                        {article.tags.length > 3 && (
                          <span className="text-xs text-gray-500">
                            +{article.tags.length - 3}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* ポイントまとめ */}
                    <div className="px-5 py-3 bg-gray-50 border-t border-gray-100">
                      <p className="text-xs font-medium text-gray-500 mb-1.5">ポイント</p>
                      <ul className="text-xs text-gray-700 space-y-0.5">
                        {article.keyPoints.slice(0, 2).map((point, index) => (
                          <li key={index} className="line-clamp-1">• {point}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </Link>
            )
            return { id: article.id, topic: article.category, article: card }
          })}
        />

        {/* 空の状態 */}
        {articles.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-500">記事がありません</p>
          </div>
        )}
        <ArticleEditor section="safe-magazine" />
      </main>
    </div>
  )
}
