import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import Guide, { metadata } from "@/app/lp/school-route-safety/page"
import sitemap from "@/app/sitemap"
import { absoluteUrl } from "@/lib/seo"
import { getArticleBySlug } from "@/lib/safe-magazine"

it("ログインやJSなしで読める通学路点検ガイドを正規URLで公開する", () => {
  const path = "/lp/school-route-safety"
  expect(metadata.alternates?.canonical).toBe(path)
  expect(sitemap().filter(entry => entry.url === absoluteUrl(path))).toHaveLength(1)
  const page = document.createElement("div")
  page.innerHTML = renderToStaticMarkup(<Guide />)
  const schema = JSON.parse(page.querySelector("script")!.textContent!)
  expect(schema.url).toBe(absoluteUrl(path))
  expect(schema.name).toBe(page.querySelector("h1")?.textContent)
  expect(schema.description).toBe(page.querySelector("p")?.textContent)
  expect(page.querySelectorAll('input[type="checkbox"]')).toHaveLength(5)
  expect(page.querySelector('a[href="/accidents"]')).toBeTruthy()
  expect(page.querySelector("a[href^='https://www.mlit.go.jp/']")?.getAttribute("href")).toBe(schema.citation)
  const article = page.querySelector('a[href^="/safe-magazine/"]')!.getAttribute("href")!
  expect(getArticleBySlug(article.split("/").pop()!)).toBeTruthy()
})
