import { BRAND } from "@/lib/brand"
import { absoluteUrl, breadcrumbList, jsonLdString } from "@/lib/seo"

export function ArticleCollectionSchema({ path, description }: {
  path: "/safe-magazine" | "/school-route-news"
  description: string
}) {
  const name = path === "/school-route-news" ? BRAND.news : BRAND.magazine
  const schema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": absoluteUrl(path),
    url: absoluteUrl(path),
    name,
    description,
    inLanguage: "ja-JP",
    isPartOf: { "@id": absoluteUrl("/#website") },
    publisher: { "@id": absoluteUrl("/#organization"), "@type": "Organization", name: BRAND.name },
    breadcrumb: breadcrumbList([{ name, path }]),
  }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema) }} />
}
