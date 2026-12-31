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

it("通学路合同点検は事故と分け、各県の集計、出典、CSVをJavaScriptなしで読める", () => {
  const page = new DOMParser().parseFromString(renderToStaticMarkup(<Guide />), "text/html")
  const block = page.querySelector("#inspection-status")!
  expect(block).toBeTruthy()
  expect(page.querySelector('a[href="#inspection-status"]')).toBeTruthy()
  for (const text of ["市町村立小学校", "2026年3月末", "76,404か所", "74,578か所", "1,826か所", "暫定", "957か所"]) {
    expect(block.textContent).toContain(text)
  }
  const table = block.querySelector("table")!
  const rows = [...table.querySelectorAll("tbody tr")]
  expect(rows).toHaveLength(47)
  const schema = JSON.parse(page.querySelector("script")!.textContent!).hasPart
  expect(schema["@type"]).toBe("Dataset")
  expect(schema.url).toBe(absoluteUrl("/lp/school-route-safety#inspection-status"))
  const pdfs = [...block.querySelectorAll("a[href^='https://www.mext.go.jp/']")].map(a => a.getAttribute("href"))
  expect(pdfs).toHaveLength(2)
  expect(schema.citation).toEqual(pdfs)
  const csv = block.querySelector("a[download]")!.getAttribute("href")!
  expect(schema.distribution.contentUrl).toBe(absoluteUrl(csv))
  const [, ...lines] = readFileSync("public" + csv, "utf8").trim().split(/\r?\n/)
  expect(lines).toHaveLength(48)
  const totals = [0, 0, 0, 0, 0]
  const areas = parseAreaIndex(JSON.parse(readFileSync("public/data/accidents/areas.json", "utf8")))
  for (const [index, { name, code }] of areas.prefectures.entries()) {
    const row = rows[index]
    expect(row.querySelector("th a")?.textContent).toBe(name)
    expect(row.querySelector("th a")?.getAttribute("href")).toBe(`/accidents/prefectures/${code}#school-route`)
    const [required, last, current, temporary] = [...row.querySelectorAll("td")].map(td => Number(td.textContent!.replaceAll(",", "")))
    expect(current + temporary).toBe(required)
    expect(last).toBeLessThanOrEqual(current)
    const values = [required, last, current, current - last, temporary]
    expect(lines[index + 1].split(",")).toEqual([name, ...values.map(String), ...pdfs, "PathGuardian"])
    values.forEach((value, i) => { totals[i] += value })
  }
  expect(totals).toEqual([76404, 73621, 74578, 957, 1826])
  expect(lines[0].split(",")).toEqual(["全国", ...totals.map(String), ...pdfs, "PathGuardian"])
  expect(lines[14]).toMatch(/^神奈川県,5141,5113,5121,8,20,/)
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

it("東京23区で選択した区の公的資料を案内し、調査の対象範囲を明記する", () => {
  const areas = parseAreaIndex(JSON.parse(readFileSync("public/data/accidents/areas.json", "utf8")))
  const wards = areas.towns.filter(area => area.code.startsWith("131") && area.name.endsWith("区"))
  expect(wards).toHaveLength(23)
  for (const ward of wards) expect(sourceForArea("13", ward)?.name).toBe(ward.name)
  expect(sourceForArea("13", { code: "13105", name: "文京区" })?.label).toContain("通学路以外も含む")
  expect(sourceForArea("13", { code: "13201", name: "八王子市" })).toBeUndefined()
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
  const pdf = "/data/lp/school-route-map-worksheet.pdf"
  const handout = page.querySelector(`a[href="${pdf}"]`)
  expect(handout?.textContent).toContain("点検シートと記入例")
  expect(handout?.textContent).toContain("PDF")
  expect(readFileSync(`public${pdf}`).subarray(0, 5).toString()).toBe("%PDF-")
  expect(sitemap().filter(entry => entry.url === absoluteUrl(pdf))).toMatchObject([{ lastModified: "2026-12-30" }])
  expect(page.querySelector("form, input:not([type=checkbox]), textarea")).toBeNull()
  const paper = page.querySelector("#paper-map table")!
  expect(paper.querySelectorAll("tbody tr")).toHaveLength(3)
  expect(paper.textContent).toContain("親子で決めた行動")
  expect(page.body.textContent).toContain("自宅の位置")
})
