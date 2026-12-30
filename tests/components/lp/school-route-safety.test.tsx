import { readFileSync } from "node:fs"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"
import Guide, { metadata } from "@/app/lp/school-route-safety/page"
import sitemap from "@/app/sitemap"
import { absoluteUrl } from "@/lib/seo"
import { getArticleBySlug } from "@/lib/safe-magazine"
import { parseAreaIndex } from "@/lib/accidents/areas"
import { SCHOOL_ROUTE_SOURCES, schoolRouteSources, sourceForArea } from "@/lib/accidents/school-route-sources"

it("全国の各都道府県から実在する市区町村に対応する公的資料を初回HTMLで案内する", () => {
  const areas = parseAreaIndex(JSON.parse(readFileSync("public/data/accidents/areas.json", "utf8")))
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(<Guide />), "text/html")
  expect(doc.querySelector('a[href="#local-maps"]')).toBeTruthy()
  const size = SCHOOL_ROUTE_SOURCES.length
  expect(doc.querySelectorAll('#school-sources details a[href^="https:"]')).toHaveLength(size)
  expect(new Set(SCHOOL_ROUTE_SOURCES.map(row => row.url)).size).toBe(size)
  expect(new Set(SCHOOL_ROUTE_SOURCES.map(row => row.code)).size).toBe(size)
  expect(doc.querySelectorAll('#school-sources a[href^="/accidents/prefectures/"]')).toHaveLength(47)
  for (const { code, name } of areas.prefectures) {
    const sources = schoolRouteSources(code)
    expect(sources.length).toBeGreaterThan(0)
    const row = doc.querySelector(`#school-sources a[href="/accidents/prefectures/${code}"]`)?.closest("li")
    expect(row?.textContent).toContain(name)
    for (const source of sources) {
      const area = [...areas.cities, ...areas.towns].find(area => area.code === source.code)!
      expect(area.name).toBe(source.name)
      expect(sourceForArea(code, area)).toEqual(source)
      expect(source.url).toMatch(/^https:\/\/[a-z0-9.-]+\.jp\//)
      expect(row?.querySelector(`a[href="${source.url}"]`)?.textContent).toContain(source.name + "の" + source.label)
    }
  }
})

it("20政令市とその区で市の資料を開き、区名が同じ別の市や都内の特別区と取り違えない", () => {
  const areas = parseAreaIndex(JSON.parse(readFileSync("public/data/accidents/areas.json", "utf8")))
  expect(areas.cities).toHaveLength(20)
  for (const city of areas.cities) {
    const pref = city.code.slice(0, 2)
    expect(sourceForArea(pref, city)?.code).toBe(city.code)
    const wards = areas.towns.filter(t => t.code.startsWith(pref) && t.name.startsWith(city.name) && t.name.endsWith("区"))
    expect(wards.length).toBeGreaterThan(0)
    for (const ward of wards) expect(sourceForArea(pref, ward)?.code).toBe(city.code)
  }
  expect(sourceForArea("13", { code: "13119", name: "板橋区" })?.code).toBe("13119")
  expect(sourceForArea("13", { code: "14152", name: "相模原市中央区" })).toBeUndefined()
  expect(sourceForArea("14", { code: "14201", name: "横須賀市" })?.url).toContain("city.yokosuka.kanagawa.jp/")
  expect(sourceForArea("14", { code: "14204", name: "鎌倉市" })).toBeUndefined()
})

it("同名の清水町と県資料に収録された市をそれぞれの資料に案内する", () => {
  expect(sourceForArea("01", { code: "01636", name: "清水町" })?.url).toContain("town.shimizu.hokkaido.jp/")
  expect(sourceForArea("22", { code: "22341", name: "清水町" })?.url).toContain("town.shimizu.shizuoka.jp/")
  expect(sourceForArea("11", { code: "11210", name: "加須市" })?.url).toMatch(/gyouda.*\.pdf#page=3$/)
  expect(sourceForArea("11", { code: "11237", name: "三郷市" })?.url).toMatch(/koshigaya.*\.pdf#page=9$/)
})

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
