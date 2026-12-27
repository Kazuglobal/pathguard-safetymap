import fs from "fs"
import path from "path"
import { describe, expect, it } from "vitest"
import { getArticleBySlug } from "@/lib/safe-magazine"
import { getLandingSafeMagazinePreview } from "@/lib/landing-safe-magazine-preview"

describe("横断歩道記事の統計指標", () => {
  const slug = "crosswalk-pedestrian-priority-5years"
  const article = getArticleBySlug(slug)!
  it("事故構成・取締り件数・実測停止率と分母を分ける", () => {
    expect(article).toBeDefined()
    for (const text of ["事故の構成比は横断回数・歩行者数・交通量あたりの事故率ではありません", "取締り件数も全違反数や違反率ではありません", "4,158件", "2,843件", "1,784件", "62.8%", "301,152件", "6,226台", "3,528台", "56.7%", "5,998台", "3,662台", "61.1%", "計94か所", "10〜16時", "8月から5〜6月", "全年齢", "38.9%"]) {
      expect(article.content).toContain(text)
    }
    expect(article.content).not.toContain("取締りが強化されてきたことは数字に表れています")
    expect(article.content).not.toContain("列の切れ目か横断歩道")
    expect(article.content).toContain("すべての車線と左右の安全")
    expect(article.sources.join(" ")).toContain("2026-crosswalk")
    expect(article.sources.join(" ")).toContain("2025-crosswalk")
  })
  it("表示本文と原稿、LPカードの精度を揃える", () => {
    const markdown = fs.readFileSync(path.join(process.cwd(), "content/safe-magazine/articles/2026-12-26-crosswalk-pedestrian-priority-5years.md"), "utf8")
    expect(markdown).toContain("# " + article.title)
    // Windows のチェックアウトでは原稿の改行が CRLF になる。本文は改行形式だけを揃えて照合する。
    expect(markdown.slice(markdown.indexOf("### リード")).trim().replace(/\r\n/g, "\n")).toBe(article.content.trim())
    const card = getLandingSafeMagazinePreview().find((item) => item.slug === slug)
    expect(card?.title).toBe(article.title)
    expect(card?.excerpt).toBe(article.excerpt)
  })
})
