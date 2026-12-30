import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import AdventurePage, { metadata } from "@/app/safety-quest/adventure/page"
import { ArticleSources } from "@/components/article-sources"
import { ArticleCollectionSchema } from "@/components/article-collection-schema"
import MagazinePage, { generateMetadata as magazineMetadata } from "@/app/safe-magazine/[slug]/page"
import NewsPage, { generateMetadata as newsMetadata } from "@/app/school-route-news/[slug]/page"
import { metadata as magazineIndex } from "@/app/safe-magazine/page"
import { metadata as newsIndex } from "@/app/school-route-news/page"
import { getAllArticles } from "@/lib/safe-magazine"
import { getAllNewsItems } from "@/lib/school-route-news"
import { BRAND } from "@/lib/brand"
import { absoluteUrl } from "@/lib/seo"
import { LpFaq } from "@/components/lp/lp-faq"
import { LP_FAQ, LP_FAQ_OPEN_COUNT } from "@/lib/lp-content"
import { adventurePath } from "@/lib/hunter/adventure/stages"

describe("公開ページの初回 HTML", () => {
  it.each([
    ["school-route-news", getAllNewsItems()[0].slug, NewsPage, newsMetadata, BRAND.name],
    ["safe-magazine", getAllArticles()[0].slug, MagazinePage, magazineMetadata, `${BRAND.magazine}編集部`],
  ] as const)("%s の署名、メタデータ、構造化データで同じ編集者を示す", async (section, slug, page, metadata, name) => {
    const props = { params: Promise.resolve({ slug }) }
    const href = `/${section}#editor`
    const url = absoluteUrl(href)
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(await page(props)), "text/html")
    const byline = doc.querySelector('a[rel="author"]')
    expect(byline?.textContent).toBe(name)
    expect(byline?.getAttribute("href")).toBe(href)
    const data = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!)
    expect(data.author).toMatchObject({ name, url })
    expect(data.publisher.name).toBe(BRAND.operator.name)
    const expected = { authors: [{ name, url }], creator: name }
    expect(await metadata(props)).toMatchObject({ ...expected, openGraph: { authors: [name] } })
    expect(section === "school-route-news" ? newsIndex : magazineIndex).toMatchObject(expected)
  })

  it.each(["/safe-magazine", "/school-route-news"] as const)("%s の構造化データとパンくずが同じ一覧を指す", (path) => {
    const html = renderToStaticMarkup(<ArticleCollectionSchema path={path} description="記事一覧" />)
    const doc = new DOMParser().parseFromString(html, "text/html")
    const data = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!)
    expect(data["@type"]).toBe("CollectionPage")
    expect(data.url).toBe(absoluteUrl(path))
    expect(data.breadcrumb.itemListElement.at(-1).item).toBe(data.url)
    expect(data.publisher["@id"]).toBe(absoluteUrl("/#organization"))
    expect(data.author.url).toBe(absoluteUrl(`${path}#editor`))
    expect(data.author["@id"]).toBe(data.author.url)
    expect(data.author.name).toBe(path === "/school-route-news" ? BRAND.name : `${BRAND.magazine}編集部`)
  })

  it("開閉状態にかかわらず紹介ページの FAQ に全回答を載せる", () => {
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<LpFaq />), "text/html")
    expect(doc.querySelectorAll("details[open]")).toHaveLength(LP_FAQ_OPEN_COUNT)
    expect([...doc.querySelectorAll("summary")].map(e => e.textContent)).toEqual(LP_FAQ.map(entry => entry.q))
    expect([...doc.querySelectorAll("details p")].map(e => e.textContent)).toEqual(LP_FAQ.map(entry => entry.a))
  })

  it("ゲームの読み込み前でも内容と利用条件を確認できる", () => {
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<AdventurePage />), "text/html")
    expect(doc.querySelector("h1")?.textContent).toContain("きけんハンター")
    expect(doc.body.textContent).toContain("写真の撮影やログインは必要ありません")
    expect(doc.querySelector('a[href="/lp/school-route-safety"]')).toBeTruthy()
    expect(metadata.alternates?.canonical).toBe(adventurePath)
    expect(metadata.openGraph?.url).toBe(adventurePath)
  })

  it("出典の説明文と URL を残し、括弧や区切りをリンクに含めない", () => {
    const url = "https://example.org/traffic?year=2025&area=13"
    const sources = [`統計資料（${url}／概要資料 https://example.org/file.pdf）`, "資料名のみ", "javascript:alert(1)"]
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<ArticleSources sources={sources} />), "text/html")
    expect([...doc.querySelectorAll("li")].map(li => li.textContent)).toEqual(sources)
    expect([...doc.links].map(a => a.href)).toEqual([url, "https://example.org/file.pdf"])
  })
})
