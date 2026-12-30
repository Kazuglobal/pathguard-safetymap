import { BRAND } from "@/lib/brand"
import { absoluteUrl, breadcrumbList, jsonLdString, OPERATOR_SCHEMA } from "@/lib/seo"
import { articleEditor } from "@/lib/seo-generator"

export function ArticleCollectionSchema({ path, description }: {
  path: "/safe-magazine" | "/school-route-news"
  description: string
}) {
  const news = path === "/school-route-news"
  const name = news ? BRAND.news : BRAND.magazine
  const schema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": absoluteUrl(path),
    url: absoluteUrl(path),
    name,
    description,
    inLanguage: "ja-JP",
    isPartOf: { "@id": absoluteUrl("/#website") },
    author: articleEditor(news ? "school-route-news" : "safe-magazine").schema,
    publisher: OPERATOR_SCHEMA,
    breadcrumb: breadcrumbList([{ name, path }]),
  }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema) }} />
}
