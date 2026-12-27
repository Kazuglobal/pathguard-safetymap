import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"

const { alertsSpy } = vi.hoisted(() => ({ alertsSpy: vi.fn() }))

vi.mock("@/hooks/use-local-safety-alerts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/use-local-safety-alerts")>()
  return {
    ...actual,
    useLocalSafetyAlerts: (options: { prefecture?: string }) => {
      alertsSpy(options.prefecture)
      return { alerts: [], isLoading: false, error: null }
    },
  }
})

vi.mock("@/hooks/use-news-read-state", () => ({
  useNewsReadState: () => ({ hydrated: true, isRead: () => false, markRead: vi.fn(), streakDays: 0 }),
}))

vi.mock("@/hooks/use-push-subscription", () => ({
  syncPushSubscriptionRegion: vi.fn(),
}))

import { NewsFeedClient } from "@/components/school-route-news/news-feed-client"
import NewsIndex from "@/app/school-route-news/page"
import { getAllNewsItems } from "@/lib/school-route-news"
import { toNewsFeedItem } from "@/lib/school-route-news-feed"
import { REGION_STORAGE_KEY } from "@/lib/user-region"

describe("安全ニュース: 通知から開いたときの地域", () => {
  beforeEach(() => {
    alertsSpy.mockClear()
    window.localStorage.clear()
  })
  afterEach(() => {
    window.history.replaceState(null, "", "/")
  })

  it("JSを動かさなくても全記事と過去の週報に直接移動できる", () => {
    const items = getAllNewsItems()
    const html = renderToStaticMarkup(<NewsIndex />)
    const doc = new DOMParser().parseFromString(html, "text/html")
    const links = [...doc.querySelectorAll('a[href^="/school-route-news/"]')].map(a => a.getAttribute("href"))
    expect(links.sort()).toEqual(items.map(item => `/school-route-news/${item.slug}`).sort())
    expect(doc.querySelectorAll("img").length).toBeLessThanOrEqual(13)
    for (const story of items.map(toNewsFeedItem)) {
      for (const field of ["content", "sources", "verifiedAt", "contentImages"]) {
        expect(story).not.toHaveProperty(field)
      }
    }
    const weekly = items.slice(0, 2).map(item => ({ ...item, newsType: "weekly_trend" as const }))
    const trends = renderToStaticMarkup(<NewsFeedClient items={weekly} />)
    for (const item of weekly) expect(trends).toContain(`/school-route-news/${item.slug}`)
  })

  it("過去の見出しを要約付きに切り替え、カテゴリで絞り込める", () => {
    const items = getAllNewsItems().filter(item => item.newsType !== "weekly_trend").slice(0, 25)
    const { container } = render(<NewsFeedClient items={items} />)
    const articleLinks = () => [...container.querySelectorAll('a[href^="/school-route-news/"]')]
    expect(articleLinks()).toHaveLength(items.length)
    expect(articleLinks()[12].querySelector("img")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /要約付きで表示/ }))
    expect(articleLinks()[12].querySelector("h3")).toHaveTextContent(items[12].title)
    fireEvent.click(screen.getByRole("button", { name: "交通事故" }))
    expect(articleLinks().map(link => link.getAttribute("href"))).toEqual(
      items.filter(item => item.category === "accident").map(item => `/school-route-news/${item.slug}`),
    )
  })

  it("?region= の都道府県でアラートを読み、保存済みの地域は書き換えない", async () => {
    window.localStorage.setItem(REGION_STORAGE_KEY, "大阪府")
    window.history.replaceState(null, "", `/school-route-news?region=${encodeURIComponent("東京都")}`)

    render(<NewsFeedClient items={[]} />)

    await waitFor(() => expect(alertsSpy).toHaveBeenLastCalledWith("東京都"))
    expect(window.localStorage.getItem(REGION_STORAGE_KEY)).toBe("大阪府")
  })

  it("?region= がなければ保存済みの地域を使う", async () => {
    window.localStorage.setItem(REGION_STORAGE_KEY, "大阪府")
    window.history.replaceState(null, "", "/school-route-news")

    render(<NewsFeedClient items={[]} />)

    await waitFor(() => expect(alertsSpy).toHaveBeenLastCalledWith("大阪府"))
  })
})
