import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import AdventurePage, { metadata } from "@/app/safety-quest/adventure/page"
import { ArticleSources } from "@/components/article-sources"
import { LpFaq } from "@/components/lp/lp-faq"
import { LP_FAQ, LP_FAQ_OPEN_COUNT } from "@/lib/lp-content"
import { adventurePath } from "@/lib/hunter/adventure/stages"

describe("公開ページの初回 HTML", () => {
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
