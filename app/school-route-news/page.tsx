import { getAllNewsItems } from "@/lib/school-route-news"
import { NewsFeedClient } from "@/components/school-route-news/news-feed-client"
import { BRAND } from "@/lib/brand"
import { publicPageMetadata } from "@/lib/seo"

const DESCRIPTION =
  "全国の通学路の事故・不審者情報・防犯や制度のニュースを、都道府県ごとのアラートと「今日、家族で何を話すか」のひとことを添えてまとめています。"

export const metadata = publicPageMetadata("/school-route-news", `${BRAND.news}（事故・不審者・防犯）`, DESCRIPTION)

export default function SchoolRouteNewsPage() {
  // 一覧で使う項目だけをブラウザに送る。出典や図版・本文は記事で表示する。
  const items = getAllNewsItems().map(({ content, contentImages, sources, verifiedAt, ...item }) => ({
    ...item, tags: item.tags.slice(0, 3), keyPoints: item.keyPoints.slice(0, 2),
  }))
  return <NewsFeedClient items={items} />
}
