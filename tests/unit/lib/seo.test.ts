// @vitest-environment node
import { describe, expect, it } from "vitest"

import robots from "@/app/robots"
import sitemap from "@/app/sitemap"
import { isProtectedPath, PROTECTED_PREFIXES } from "@/lib/auth/protected-paths"
import { BRAND } from "@/lib/brand"
import { LP_AWARD, LP_FAQ, LP_FEATURES, LP_HERO, LP_META } from "@/lib/lp-content"
import { getAllArticles } from "@/lib/safe-magazine"
import { getAllNewsItems } from "@/lib/school-route-news"
import { DEFAULT_SHARE_IMAGE, SITE_URL, absoluteUrl, buildLpJsonLd, jsonLdString, publicPageMetadata } from "@/lib/seo"
import { generateArticleSchema } from "@/lib/seo-generator"

describe("robots.txt", () => {
  const rules = robots().rules
  const rule = Array.isArray(rules) ? rules[0] : rules
  const allow = [rule?.allow ?? []].flat()
  const disallow = [rule?.disallow ?? []].flat()

  it("ログインが要る画面と API をすべて検索から外す", () => {
    for (const prefix of PROTECTED_PREFIXES) {
      expect(disallow.some((path) => prefix === path || prefix.startsWith(path)), prefix).toBe(true)
    }
    expect(disallow).toContain("/api/")
  })

  it("公開ページの描画に必要な公開APIを明示的に許可する", () => {
    expect(allow).toContain("/")
    expect(allow).toContain("/api/local-safety-alerts")
    expect(allow).toContain("/api/safety-quest/")
  })

  it("紹介ページ・ニュース・マガジン・ホームは外さず、サイトマップを示す", () => {
    for (const path of ["/lp", "/landing", "/school-route-news", "/safe-magazine", "/accidents", "/safety-quest"]) {
      expect(disallow.some((d) => path.startsWith(d)), path).toBe(false)
    }
    expect(robots().sitemap).toBe(`${SITE_URL}/sitemap.xml`)
  })

  it("Google・Bing・AI検索に同じ公開範囲を示し、公開URLをブロックしない", () => {
    expect(rule.userAgent).toBe("*")
    for (const entry of sitemap()) {
      const { pathname } = new URL(entry.url)
      expect(disallow.some(prefix => pathname.startsWith(prefix)), pathname).toBe(false)
    }
  })
})

describe("sitemap.xml", () => {
  const entries = sitemap()
  const paths = entries.map((entry) => new URL(entry.url).pathname)

  it("ログインが要るページを載せない", () => {
    expect(paths.filter((path) => isProtectedPath(path))).toEqual([])
    expect(paths).not.toContain("/register")
    expect(paths).not.toContain("/login")
    expect(paths).toContain("/safety-quest/adventure")
    expect(paths).not.toContain("/")
    expect(entries.every(entry => !new URL(entry.url).search && !new URL(entry.url).hash)).toBe(true)
  })

  it("紹介ページ・主要公開ページと、すべてのニュース・マガジン記事を絶対URLで載せる", () => {
    for (const path of ["/lp", "/globalbunny", "/landing", "/school-route-news", "/safe-magazine", "/accidents", "/safety-quest"]) {
      expect(paths).toContain(path)
    }
    for (const item of getAllNewsItems()) expect(paths).toContain(`/school-route-news/${item.slug}`)
    for (const article of getAllArticles()) expect(paths).toContain(`/safe-magazine/${article.slug}`)
    for (const entry of entries) expect(entry.url.startsWith(SITE_URL)).toBe(true)
    expect(new Set(paths).size).toBe(paths.length)

    const newsIndex = entries.find((entry) => new URL(entry.url).pathname === "/school-route-news")
    const magazineIndex = entries.find((entry) => new URL(entry.url).pathname === "/safe-magazine")
    expect(newsIndex?.lastModified).toBeInstanceOf(Date)
    expect(magazineIndex?.lastModified).toBeInstanceOf(Date)
  })

  it("記事内の特集リンクはリダイレクトを挟まず正規ページを指す", () => {
    for (const article of [...getAllArticles(), ...getAllNewsItems()]) {
      for (const match of article.content.matchAll(/\]\((\/safe-magazine\/[^)?#\s]+)/g)) {
        expect(paths, article.slug).toContain(match[1])
      }
    }
  })

  it("記事の最終変更日は公開日以降とし、サムネイルがある場合だけ画像を載せる", () => {
    const items = [
      ...getAllNewsItems().map((item) => ({ ...item, section: "school-route-news" })),
      ...getAllArticles().map((item) => ({ ...item, section: "safe-magazine" })),
    ]
    const byUrl = new Map(entries.map((entry) => [entry.url, entry]))
    for (const item of items) {
      const entry = byUrl.get(absoluteUrl(`/${item.section}/${item.slug}`))
      expect(entry?.lastModified).toBeInstanceOf(Date)
      expect((entry?.lastModified as Date).getTime()).toBeGreaterThanOrEqual(Date.parse(item.publishedDate))
      expect(entry?.images).toEqual(item.thumbnailUrl ? [absoluteUrl(item.thumbnailUrl)] : undefined)
    }
  })
})

describe("公開ページと記事のメタデータ", () => {
  it("記事ごとの正規URL・発行元・出典・パンくずを構造化データにも使う", () => {
    for (const [section, items] of [["safe-magazine", getAllArticles()], ["school-route-news", getAllNewsItems()]] as const) {
      for (const item of items) {
        const schema = generateArticleSchema(item, section)
        const path = absoluteUrl(`/${section}/${item.slug}`)
        expect(schema.url).toBe(path)
        expect(schema.headline).toBe(item.title)
        expect(schema.datePublished).toBe(item.publishedDate)
        expect(schema.citation).toEqual(item.sources)
        const editor = absoluteUrl(`/${section}#editor`)
        expect(schema.author).toEqual({
          "@type": "Organization",
          "@id": editor,
          name: section === "school-route-news" ? BRAND.name : `${BRAND.magazine}編集部`,
          url: editor,
        })
        expect(schema.publisher["@id"]).toBe(absoluteUrl("/#organization"))
        expect(schema.publisher.name).toBe("Globalbunny")
        expect(schema.mainEntityOfPage["@id"]).toBe(path)
        expect(schema.mainEntityOfPage.breadcrumb.itemListElement.map(entry => entry.item)).toEqual([
          absoluteUrl("/lp"), absoluteUrl(`/${section}`), path,
        ])
      }
    }
  })

  it("一覧ページの共有カードにページ固有のタイトルと画像を設定する", () => {
    const metadata = publicPageMetadata("/safe-magazine", "通学路の交通安全", "子どもの交通安全を学ぶ特集")
    expect(metadata.alternates?.canonical).toBe("/safe-magazine")
    expect(metadata.openGraph).toMatchObject({
      url: "/safe-magazine",
      title: expect.stringContaining("通学路の交通安全"),
      images: [{ url: DEFAULT_SHARE_IMAGE }],
    })
    expect(metadata.twitter).toMatchObject({ images: [DEFAULT_SHARE_IMAGE] })
  })

  it("記事の構造化データに共有用の代替画像を流用しない", () => {
    const [article] = getAllArticles()
    const noThumbnail = { ...article, thumbnailUrl: undefined }
    expect(generateArticleSchema(noThumbnail).image).toBeUndefined()
    const absoluteImage = "https://media.path-guardian.com/test.jpg"
    expect(generateArticleSchema({ ...article, thumbnailUrl: absoluteImage }).image).toBe(absoluteImage)
  })
})

describe("紹介ページの検索向けの文", () => {
  it("タイトル・説明・見出しの近くに「通学路」「危険」「キケン」を入れる", () => {
    expect(LP_META.title).toMatch(/通学路/)
    expect(LP_META.title).toMatch(/危険/)
    expect(LP_META.title).toMatch(/キケン/)
    expect(LP_META.description).toMatch(/通学路の危険箇所/)
    expect(LP_HERO.eyebrow).toMatch(/通学路の危険/)
    expect(LP_FAQ.some((item) => item.q.includes("通学路の危険箇所"))).toBe(true)
  })

  it("構造化データのよくある質問と機能は、画面に出している文と同じ", () => {
    const data = buildLpJsonLd({ description: LP_META.description, faq: LP_FAQ, features: LP_FEATURES.map((f) => f.title) })
    const graph = data["@graph"] as Array<Record<string, unknown>>
    expect(graph.find(node => node["@type"] === "WebSite")).toMatchObject({
      name: BRAND.name, alternateName: BRAND.reading, url: absoluteUrl("/lp"),
      publisher: { "@id": absoluteUrl("/#organization") },
    })
    expect(graph.find(node => node["@type"] === "Organization")).toMatchObject({
      "@id": absoluteUrl("/#organization"), name: "Globalbunny", url: absoluteUrl("/globalbunny"),
    })
    expect(LP_HERO.sub).toContain(BRAND.reading)
    const faq = graph.find((node) => node["@type"] === "FAQPage") as { mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }> }
    expect(faq.mainEntity.map((q) => q.name)).toEqual(LP_FAQ.map((item) => item.q))
    expect(faq.mainEntity.map((q) => q.acceptedAnswer.text)).toEqual(LP_FAQ.map((item) => item.a))
    const app = graph.find((node) => node["@type"] === "WebApplication") as { offers: { price: string }; featureList: string[] }
    expect(app.offers.price).toBe("0")
    expect(app.featureList).toEqual(LP_FEATURES.map((f) => f.title))
  })

  it("受賞歴を運営とウェブアプリの award に入れ、説明文にも書く", () => {
    const data = buildLpJsonLd({ description: LP_META.description, faq: LP_FAQ, features: [], awards: [LP_AWARD.schemaText] })
    const graph = data["@graph"] as Array<Record<string, unknown>>
    for (const type of ["Organization", "WebApplication"]) {
      expect(graph.find((node) => node["@type"] === type)?.award).toEqual(["JAPAN AX Player AWARD 2026 LINEスクール特別賞"])
    }
    expect(LP_META.description).toContain(LP_AWARD.schemaText)
    const withoutAwards = buildLpJsonLd({ description: "", faq: [], features: [] })["@graph"] as Array<Record<string, unknown>>
    expect(withoutAwards.some((node) => "award" in node)).toBe(false)
  })

  it("JSON-LD を <script> に埋めても閉じタグで抜け出せない", () => {
    expect(jsonLdString({ a: "</script><script>alert(1)</script>" })).not.toContain("</script>")
  })
})
