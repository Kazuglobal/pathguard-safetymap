import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import { EditorialCover } from "@/components/editorial-cover"
import { editorialCoverVariants } from "@/lib/editorial-covers"

const src = "/images/school-route-news/thumbnails/school-zone-20261001.jpg"

function cover(hero = false, priority = false) {
  const html = renderToStaticMarkup(<EditorialCover src={src} alt="通学路の交差点" hero={hero} priority={priority} />)
  return new DOMParser().parseFromString(html, "text/html")
}

describe("ニュースと特集の表紙", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("通常の一覧画像は遅延読み込みし、表示幅に応じて静的な WebP を選べる", () => {
    vi.stubEnv("NEXT_PUBLIC_EDITORIAL_WEBP", "1")
    const doc = cover()
    const source = doc.querySelector('picture source[type="image/webp"]')
    expect(source?.getAttribute("sizes")).toContain("192px")
    expect(source?.getAttribute("srcset")).toBe(
      [480, 800, 1280].map(w => `/images/editorial-covers/school-route-news/school-zone-20261001-${w}.webp ${w}w`).join(", "),
    )
    const fallback = doc.querySelector("picture img")
    expect(fallback?.getAttribute("src")).toBe(src)
    expect(fallback?.getAttribute("alt")).toBe("通学路の交差点")
    expect(fallback?.getAttribute("loading")).toBe("lazy")
    expect(fallback?.hasAttribute("fetchpriority")).toBe(false)
  })

  it("一覧先頭の画像はカード用の幅と切り抜きのまま優先して取得する", () => {
    vi.stubEnv("NEXT_PUBLIC_EDITORIAL_WEBP", "1")
    const doc = cover(false, true)
    const img = doc.querySelector("picture img")
    expect(doc.querySelector("source")?.getAttribute("sizes")).toContain("192px")
    expect(img?.classList.contains("object-cover")).toBe(true)
    expect(img?.getAttribute("loading")).toBe("eager")
    expect(img?.getAttribute("fetchpriority")).toBe("high")
    expect(doc.querySelector('link[rel="preload"][as="image"]')).toBeNull()
  })

  it("記事冒頭は読み込みを優先し、原寸 JPEG の二重取得を招く先読みをしない", () => {
    vi.stubEnv("NEXT_PUBLIC_EDITORIAL_WEBP", "1")
    const doc = cover(true)
    expect(doc.querySelector("source")?.getAttribute("sizes")).toBe("100vw")
    expect(doc.querySelector("img")?.getAttribute("loading")).toBe("eager")
    expect(doc.querySelector("img")?.getAttribute("fetchpriority")).toBe("high")
    expect(doc.querySelector('link[rel="preload"][as="image"]')).toBeNull()
  })

  it("画像を生成しない開発環境では元の URL のみを参照する", () => {
    vi.stubEnv("NEXT_PUBLIC_EDITORIAL_WEBP", undefined)
    expect(cover().querySelector("source")).toBeNull()
    expect(cover().querySelector("img")?.getAttribute("src")).toBe(src)
  })

  it("生成したニュース画像には印を付け、小さな枠では短い言い方にする", () => {
    const label = (small: boolean, image = src) => {
      const html = renderToStaticMarkup(<EditorialCover src={image} alt="" small={small} />)
      return new DOMParser().parseFromString(html, "text/html").querySelector("span")?.textContent
    }
    expect(label(false)).toBe("AI生成イメージ")
    expect(label(true)).toBe("AI生成")
    expect(label(true, src.replace("school-route-news", "safe-magazine"))).toBeUndefined()
  })

  it("2つの編集部の画像が同じファイル名でも衝突しない", () => {
    const magazine = editorialCoverVariants(src.replace("school-route-news", "safe-magazine"))
    expect(magazine).toHaveLength(3)
    expect(magazine[0].src).toContain("/safe-magazine/")
    expect(magazine[0].src).not.toBe(editorialCoverVariants(src)[0].src)
  })

  it.each([
    "https://example.com" + src, src + "?size=large", src.replace(".jpg", ".svg"),
    src.replace("thumbnails/", "thumbnails/../"), src.replace("thumbnails/", "articles/"),
    src.replace("school-route-news", "uploads"),
  ])("対象外のURLには別画像を作らない %s", other => {
    expect(editorialCoverVariants(other)).toEqual([])
  })
})
