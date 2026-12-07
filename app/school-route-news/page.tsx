import { getAllNewsItems } from "@/lib/school-route-news"
import { NewsFeedClient } from "@/components/school-route-news/news-feed-client"
import { BRAND } from "@/lib/brand"
import { publicPageMetadata } from "@/lib/seo"

const DESCRIPTION =
  "全国の通学路の事故・不審者情報・防犯や制度のニュースを、都道府県ごとのアラートと「今日、家族で何を話すか」のひとことを添えてまとめています。"

export const metadata = publicPageMetadata("/school-route-news", `${BRAND.news}（事故・不審者・防犯）`, DESCRIPTION)

export default function SchoolRouteNewsPage() {
  // 記事全文（content）は詳細ページ専用。フィードに直列化しない
  const items = getAllNewsItems().map(({ content, ...item }) => item)
  return <NewsFeedClient items={items} />
}
