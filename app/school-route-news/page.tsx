import { getAllNewsItems } from "@/lib/school-route-news"
import { toNewsFeedItem } from "@/lib/school-route-news-feed"
import { NewsFeedClient } from "@/components/school-route-news/news-feed-client"
import { ArticleCollectionSchema } from "@/components/article-collection-schema"
import { BRAND } from "@/lib/brand"
import { publicPageMetadata } from "@/lib/seo"

const DESCRIPTION =
  "全国の通学路の事故・不審者情報・防犯や制度のニュースを、都道府県ごとのアラートと「今日、家族で何を話すか」のひとことを添えてまとめています。"

export const metadata = publicPageMetadata("/school-route-news", `${BRAND.news}（事故・不審者・防犯）`, DESCRIPTION)

export default function SchoolRouteNewsPage() {
  const items = getAllNewsItems().map(toNewsFeedItem)
  return (
    <>
      <ArticleCollectionSchema path="/school-route-news" description={DESCRIPTION} />
      <NewsFeedClient items={items} />
    </>
  )
}
