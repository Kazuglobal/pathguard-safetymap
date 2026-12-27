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
  const sources = Array.from(page.querySelectorAll('a[href^="https://"]'), link => link.getAttribute("href"))
  expect(sources).toEqual(expect.arrayContaining([
    expect.stringMatching(/^https:\/\/www\.mlit\.go\.jp\//),
    expect.stringMatching(/^https:\/\/www\.npa\.go\.jp\//),
    expect.stringMatching(/^https:\/\/www\.city\.choshi\.chiba\.jp\//),
  ]))
  expect([...schema.citation].sort()).toEqual(sources.sort())
  expect(schema.dateModified).toBe(page.querySelector("time")?.dateTime)
  expect(sitemap().find(entry => entry.url === schema.url)?.lastModified).toBe(schema.dateModified)
  const article = page.querySelector('a[href^="/safe-magazine/"]')!.getAttribute("href")!
  expect(getArticleBySlug(article.split("/").pop()!)).toBeTruthy()
})

it("記入例と紙の記入欄を同じガイドに置き、名前や住所を入力させない", () => {
  const page = new DOMParser().parseFromString(renderToStaticMarkup(<Guide />), "text/html")
  expect(page.querySelector("h1")?.textContent).toContain("通学路の危険箇所マップ")
  expect(page.querySelector("figure")?.textContent).toContain("架空")
  expect(page.querySelector("figure")?.textContent).toContain("公園の角")
  expect(page.querySelector("figure")?.textContent).toContain("駐車場")
  expect(page.querySelector('a[href="#example"]')).toBeTruthy()
  expect(page.querySelector("#example")).toBeTruthy()
  expect(page.querySelector("button")?.textContent).toContain("印刷")
  expect(page.querySelector("form, input:not([type=checkbox]), textarea")).toBeNull()
  expect(page.querySelectorAll("table tbody tr")).toHaveLength(3)
  expect(page.querySelector("table")?.textContent).toContain("親子で決めた行動")
  expect(page.body.textContent).toContain("自宅の位置")
})
