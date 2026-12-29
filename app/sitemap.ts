import type { MetadataRoute } from "next"
import { magazineMapTopic, newsMapRegion } from "@/lib/accidents/editorial-maps"
import { ACCIDENT_PREFECTURES } from "@/lib/accidents/prefectures"
import { LP_AWARD } from "@/lib/lp-content"
import { getAllArticles } from "@/lib/safe-magazine"
import { getAllNewsItems } from "@/lib/school-route-news"
import { ACCIDENT_REPORT_UPDATED, STATIC_SITEMAP_PAGES, absoluteUrl } from "@/lib/seo"

// 事故マップや地域資料を追加したページの変更日。記事そのものの公開日は変更しない。
const editorialMapsUpdated = new Date("2026-12-28")

// /sitemap.xml。記事のデータを読むので EDITORIAL の Worker に振り分ける(open-next.config.ts・cloudflare/router-paths.ts)
function toDate(value: string): Date | undefined {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function latestDate(dates: Array<Date | undefined>): Date | undefined {
  let latest: Date | undefined
  for (const date of dates) {
    if (!date) continue
    if (!latest || date.getTime() > latest.getTime()) latest = date
  }
  return latest
}

export default function sitemap(): MetadataRoute.Sitemap {
  const items = getAllNewsItems()
  const articles = getAllArticles()
  const news: MetadataRoute.Sitemap = items.map((item) => ({
    url: absoluteUrl(`/school-route-news/${item.slug}`),
    lastModified: latestDate([toDate(item.publishedDate), newsMapRegion(item) ? editorialMapsUpdated : undefined]),
    images: item.thumbnailUrl ? [absoluteUrl(item.thumbnailUrl)] : undefined,
    changeFrequency: "monthly",
    priority: 0.6,
  }))
  const magazine: MetadataRoute.Sitemap = articles.map((article) => ({
    url: absoluteUrl(`/safe-magazine/${article.slug}`),
    lastModified: latestDate([toDate(article.publishedDate), magazineMapTopic(article.slug) ? editorialMapsUpdated : undefined]),
    images: article.thumbnailUrl ? [absoluteUrl(article.thumbnailUrl)] : undefined,
    changeFrequency: "monthly",
    priority: 0.6,
  }))
  const latestNewsDate = latestDate(items.map((item) => toDate(item.publishedDate)))
  const latestMagazineDate = latestDate(articles.map((article) => toDate(article.publishedDate)))
  const latestContentDate = latestDate([latestNewsDate, latestMagazineDate])

  const pages: MetadataRoute.Sitemap = STATIC_SITEMAP_PAGES.map((page) => ({
    url: absoluteUrl(page.path),
    images: page.image ? [absoluteUrl(page.image)] : undefined,
    lastModified:
      page.path === "/school-route-news"
        ? latestDate([latestNewsDate, editorialMapsUpdated])
        : page.path === "/safe-magazine"
          ? latestDate([latestMagazineDate, editorialMapsUpdated])
          : page.path === "/landing"
            ? latestContentDate
            : page.lastModified,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }))
  const regions = ACCIDENT_PREFECTURES.map(({ path }) => ({ url: absoluteUrl(path), lastModified: ACCIDENT_REPORT_UPDATED }))
  return [...pages, { url: absoluteUrl(LP_AWARD.articlePath) }, ...regions, ...news, ...magazine]
}
