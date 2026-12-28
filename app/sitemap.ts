import type { MetadataRoute } from "next"
import { ACCIDENT_PREFECTURES } from "@/lib/accidents/prefectures"
import { LP_AWARD } from "@/lib/lp-content"
import { getAllArticles } from "@/lib/safe-magazine"
import { getAllNewsItems } from "@/lib/school-route-news"
import { ACCIDENT_REPORT_UPDATED, STATIC_SITEMAP_PAGES, absoluteUrl } from "@/lib/seo"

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
  const news: MetadataRoute.Sitemap = getAllNewsItems().map((item) => ({
    url: absoluteUrl(`/school-route-news/${item.slug}`),
    lastModified: toDate(item.publishedDate),
    images: item.thumbnailUrl ? [absoluteUrl(item.thumbnailUrl)] : undefined,
    changeFrequency: "monthly",
    priority: 0.6,
  }))
  const magazine: MetadataRoute.Sitemap = getAllArticles().map((article) => ({
    url: absoluteUrl(`/safe-magazine/${article.slug}`),
    lastModified: toDate(article.publishedDate),
    images: article.thumbnailUrl ? [absoluteUrl(article.thumbnailUrl)] : undefined,
    changeFrequency: "monthly",
    priority: 0.6,
  }))
  const latestNewsDate = latestDate(news.map((entry) => (entry.lastModified instanceof Date ? entry.lastModified : undefined)))
  const latestMagazineDate = latestDate(magazine.map((entry) => (entry.lastModified instanceof Date ? entry.lastModified : undefined)))
  const latestContentDate = latestDate([latestNewsDate, latestMagazineDate])

  const pages: MetadataRoute.Sitemap = STATIC_SITEMAP_PAGES.map((page) => ({
    url: absoluteUrl(page.path),
    lastModified:
      page.path === "/school-route-news"
        ? latestNewsDate
        : page.path === "/safe-magazine"
          ? latestMagazineDate
          : page.path === "/landing"
            ? latestContentDate
            : page.lastModified,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }))
  const regions = ACCIDENT_PREFECTURES.map(({ path }) => ({ url: absoluteUrl(path), lastModified: ACCIDENT_REPORT_UPDATED }))
  return [...pages, { url: absoluteUrl(LP_AWARD.articlePath) }, ...regions, ...news, ...magazine]
}
