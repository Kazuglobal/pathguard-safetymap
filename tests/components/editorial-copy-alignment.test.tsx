import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import SchoolRouteNewsPage from "@/app/school-route-news/page"
import NewsDetailPage from "@/app/school-route-news/[slug]/page"
import SafeMagazinePage from "@/app/safe-magazine/page"
import { SchoolRouteNewsSection } from "@/components/landing/SchoolRouteNewsSection"
import { NewsFeedClient } from "@/components/school-route-news/news-feed-client"
import { getLandingNewsPreview } from "@/lib/landing-news-preview"
import { getAllNewsItems } from "@/lib/school-route-news"
import { toNewsFeedItem } from "@/lib/school-route-news-feed"
import { CATEGORIES, getAllArticles, type CategoryKey } from "@/lib/safe-magazine"

vi.mock("next/image", () => ({
  default: ({ fill: _fill, priority: _priority, ...props }: any) => <img {...props} />,
}))

vi.mock("next/link", () => ({
  default: ({ href, prefetch: _prefetch, children, ...props }: any) => (
    <a href={typeof href === "string" ? href : "#"} {...props}>
      {children}
    </a>
  ),
}))

describe("editorial copy alignment", () => {
  it("renders the newest curated school route story in the landing news section", () => {
    render(<SchoolRouteNewsSection />)

    // 見出しの全角の空白を、半角にまとめずにそのまま比べる
    expect(screen.getByText(getLandingNewsPreview(1)[0].title, { normalizer: (text) => text })).toBeInTheDocument()
  })

  it("renders the landing school route news badge as editorially curated", () => {
    render(<SchoolRouteNewsSection />)

    expect(screen.getByText("編集部選定")).toBeInTheDocument()
    expect(screen.queryByText("リアルタイム")).not.toBeInTheDocument()
  })

  it("keeps the landing school route news header compact on mobile", () => {
    render(<SchoolRouteNewsSection />)

    const title = screen.getByRole("heading", { name: "通学路の安全ニュース" })
    const badge = screen.getByText("編集部選定")
    const seeAllLink = screen.getByRole("link", { name: /すべて見る/ })
    const titleRow = title.parentElement
    const header = seeAllLink.parentElement

    expect(header).toHaveClass(
      "flex-col",
      "items-start",
      "gap-2",
      "md:flex-row",
      "md:items-center",
      "md:justify-between"
    )
    expect(titleRow).toHaveClass("min-w-0")
    expect(title).toHaveClass("whitespace-nowrap")
    expect(badge).toHaveClass("flex-shrink-0", "whitespace-nowrap")
    expect(seeAllLink).toHaveClass("self-start", "whitespace-nowrap")
  })

  it("renders the school route news page subtitle without realtime wording", () => {
    render(<SchoolRouteNewsPage />)

    expect(screen.getByText("編集部が選んだ通学路の安全トピック")).toBeInTheDocument()
    expect(screen.queryByText("全国の通学路に関するリアルタイムニュース")).not.toBeInTheDocument()
  })

  it("relabels breaking badges as curated highlights instead of速報", () => {
    const { unmount } = render(<SchoolRouteNewsPage />)
    expect(screen.queryByText("速報")).not.toBeInTheDocument()
    unmount()

    // 新しい記事に印があるかは日によって変わるので、印を付けた記事で確かめる
    const [item] = getAllNewsItems().map(toNewsFeedItem)
    render(<NewsFeedClient items={[{ ...item, isBreaking: true }]} />)
    expect(screen.getByText("注目")).toBeInTheDocument()
    expect(screen.queryByText("速報")).not.toBeInTheDocument()
  })

  it("keeps the curated highlight label on the school route news detail page", async () => {
    const highlighted = getAllNewsItems().find((item) => item.isBreaking)
    expect(highlighted).toBeDefined()
    render(
      await NewsDetailPage({
        params: Promise.resolve({ slug: highlighted!.slug }),
      })
    )

    expect(screen.getByText("注目")).toBeInTheDocument()
    expect(screen.queryByText("速報")).not.toBeInTheDocument()
  })

  it("renders the safe magazine page subtitle as feature content", () => {
    render(<SafeMagazinePage />)

    expect(screen.getByText("通学路の安全に関する特集記事")).toBeInTheDocument()
    expect(screen.queryByText("通学路の安全に関する最新情報")).not.toBeInTheDocument()
  })

  it("特集一覧の全記事へ直接移動でき、テーマを選んだ後も全件に戻れる", () => {
    const { container } = render(<SafeMagazinePage />)
    const articles = getAllArticles()
    const urls = () => [...container.querySelectorAll('a[href^="/safe-magazine/"]')].map(link => link.getAttribute("href"))
    const allUrls = articles.map(item => `/safe-magazine/${item.slug}`)
    expect(urls()).toEqual(allUrls)
    const filter = within(screen.getByRole("group", { name: "特集のテーマ" }))
    const category = articles[0].category as CategoryKey
    const choice = filter.getByRole("button", { name: CATEGORIES[category].label })
    fireEvent.click(choice)
    expect(choice).toHaveAttribute("aria-pressed", "true")
    expect(urls()).toEqual(allUrls.filter((_, i) => articles[i].category === category))
    fireEvent.click(filter.getByRole("button", { name: "すべて" }))
    expect(urls()).toEqual(allUrls)
  })
})
