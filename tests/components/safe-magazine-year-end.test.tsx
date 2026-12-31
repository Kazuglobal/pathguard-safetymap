import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import ArticlePage, { generateMetadata } from "@/app/safe-magazine/[slug]/page"
import { getLandingSafeMagazinePreview } from "@/lib/landing-safe-magazine-preview"
import { getArticleBySlug } from "@/lib/safe-magazine"
import { absoluteUrl } from "@/lib/seo"

const slug = "year-end-accident-map"
const article = getArticleBySlug(slug)!
const pageProps = { params: Promise.resolve({ slug }) }

describe("SAFE MAGAZINE 年末年始の番外編", () => {
  it("記事の前後から、ログインや本体の地図を経由せず独立した地図を開く", async () => {
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(await ArticlePage(pageProps)), "text/html")
    const links = [...doc.querySelectorAll('a[href="/special/year-end/"]')]
    expect(doc.body.innerHTML).not.toContain("workers.dev")
    expect(links).toHaveLength(2)
    const body = doc.querySelector("article")!
    expect(links[0].compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(links[1].compareDocumentPosition(body) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    for (const link of links) {
      expect(link.textContent).toContain("年末年始の人身事故マップを開く")
      expect(link.getAttribute("target")).toBe("_blank")
      expect(link.getAttribute("rel")).toContain("noreferrer")
      expect(link.parentElement?.textContent).toContain("期間限定")
    }
    expect(doc.querySelector('a[href^="/accidents"]')).toBeNull()
    const maps = [...doc.querySelectorAll("figure a")]
    expect(maps.map((link) => link.getAttribute("href"))).toEqual(article.contentImages!.map((image) => image.url))
    expect(maps.every((link) => link.textContent?.includes("大きく見る"))).toBe(true)
  })

  it("共有先は掲載サイトの記事で、専用の表紙と全国図2枚がある", async () => {
    const metadata = await generateMetadata(pageProps)
    const url = absoluteUrl(`/safe-magazine/${slug}`)
    expect(metadata.alternates?.canonical).toBe(url)
    expect(metadata.openGraph?.url).toBe(url)
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      images: [absoluteUrl(article.thumbnailUrl!)],
    })
    expect(article.contentImages?.map(({ id }) => id)).toEqual(["december", "january"])
    for (const { url } of article.contentImages!) {
      expect(existsSync(join(process.cwd(), "public", url))).toBe(true)
    }
  })

  it("番外編の地図は記事専用の独立した文書で、共有先にも公式URLを使う", () => {
    const source = readFileSync(join(process.cwd(), "supplements/year-end/index.html"), "utf8")
    const doc = new DOMParser().parseFromString(source, "text/html")
    const target = new URL(article.featureLink!.href, "https://path-guardian.com").href
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(target)
    expect(doc.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe(target)
    expect(doc.querySelector('meta[name="twitter:card"]')?.getAttribute("content")).toBe("summary_large_image")
    expect(doc.querySelector("#map")).toBeTruthy()
    expect(doc.querySelector("iframe, base, meta[http-equiv=refresh]")).toBeNull()
    expect(source).not.toMatch(/workers\.dev|noindex|\/_next\//)
  })

  it("原稿・記事カード・集計値を揃える", () => {
    const source = readFileSync(join(process.cwd(), "content/safe-magazine/articles", article.id + ".md"), "utf8")
    expect(source.replace(/\r\n/g, "\n").trim()).toBe(`# ${article.title}\n\n${article.content.trim()}`)
    expect(getLandingSafeMagazinePreview(Infinity).find((item) => item.slug === slug)).toMatchObject({
      title: article.title, excerpt: article.excerpt, thumbnailUrl: article.thumbnailUrl,
    })
    const usual = 1772530 / 2100
    for (const [accidents, days] of [[36539, 42], [25957, 42], [62496, 84]]) {
      const change = (accidents / days / usual - 1) * 100
      expect(article.content).toContain(Math.abs(change).toFixed(1) + "%")
      expect(article.content).toContain(Math.round(accidents / days) + "件")
    }
    expect(article.sources.join(" ")).toContain("https://www.npa.go.jp/")
  })
})
