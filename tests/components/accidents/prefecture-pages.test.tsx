import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import Page, { generateMetadata, generateStaticParams } from '@/app/accidents/prefectures/[code]/page'
import NationalReport, { metadata as nationalMetadata } from '@/app/accidents/prefectures/page'
import { PrefectureLinks } from '@/components/accidents/prefecture-links'
import sitemap from '@/app/sitemap'
import { parseAreaIndex } from '@/lib/accidents/areas'
import { readExplorerState } from '@/lib/accidents/explorer-url'
import { ACCIDENT_PLACES_META } from '@/lib/accidents/places'
import { NATIONAL_HOURS, TOWN_PREFECTURES, TOWN_YEARS, countText, sum } from '@/lib/lp-town'
import { absoluteUrl } from '@/lib/seo'

vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))

const read = (file: string) => JSON.parse(readFileSync(`public/data/accidents/${file}.json`, 'utf8'))
const areas = parseAreaIndex(read('areas'))
const paramsFor = (code: string) => ({ params: Promise.resolve({ code }) })

describe('都道府県別の交通事故統計', () => {
  it('全国の都道府県別と時間帯別の合計は一致し、全47地域への直接リンクがある', async () => {
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(await NationalReport()), 'text/html')
    const path = '/accidents/prefectures'
    expect(nationalMetadata.alternates?.canonical).toBe(path)
    expect(sitemap().filter(entry => entry.url === absoluteUrl(path))).toHaveLength(1)
    expect([...doc.querySelectorAll('#regions a')].map(a => a.getAttribute('href')))
      .toEqual(TOWN_PREFECTURES.map(({ code }) => `${path}/${code}`))
    expect(doc.querySelectorAll('#hourly tbody tr')).toHaveLength(24)
    for (const table of doc.querySelectorAll('table')) {
      const rows = [...table.querySelectorAll('tbody tr')]
      for (const [column, counts] of [NATIONAL_HOURS.walk, NATIONAL_HOURS.bike].entries()) {
        const displayed = rows.map(row => Number(row.querySelectorAll('td')[column].textContent!.replaceAll(',', '')))
        expect(sum(displayed)).toBe(sum(counts))
        if (rows.length === 24) expect(displayed).toEqual(counts)
      }
    }
  })

  it('47都道府県が地図のリンク・事前生成・サイトマップで一致する', () => {
    const nav = renderToStaticMarkup(<PrefectureLinks />)
    const urls = sitemap().map(entry => entry.url)
    expect(TOWN_YEARS.first).toBe(ACCIDENT_PLACES_META.firstYear)
    expect(TOWN_YEARS.last).toBe(ACCIDENT_PLACES_META.lastYear)
    const params = areas.prefectures.map(({ code }) => ({ code }))
    expect(params).toHaveLength(47)
    expect(generateStaticParams()).toEqual(params)
    for (const { code } of params) {
      const path = `/accidents/prefectures/${code}`
      expect(nav).toContain(`href="${path}"`)
      expect(urls.filter(url => url === absoluteUrl(path))).toHaveLength(1)
    }
  })

  it.each(TOWN_PREFECTURES)('$name の集計・出典・地域別リンクが初回HTMLだけで読める', async ({ code, name }) => {
    const props = paramsFor(code)
    const path = `/accidents/prefectures/${code}`
    const metadata = await generateMetadata(props)
    const { walk, bike } = read('regions/' + code)
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(await Page(props)), 'text/html')
    expect(doc.querySelector('h1')?.textContent).toContain(name)
    expect(metadata.alternates?.canonical).toBe(path)
    expect(metadata.openGraph?.url).toBe(path)
    expect(metadata.description).toContain(countText(walk))
    expect(metadata.description).toContain(countText(bike))
    expect(doc.body.textContent).toContain(metadata.description)
    expect(doc.querySelector('a[href="/accidents/prefectures"]')).toBeTruthy()
    expect(doc.querySelectorAll('#hourly tbody tr')).toHaveLength(24)
    for (const table of doc.querySelectorAll('table')) {
      const rows = [...table.querySelectorAll('tbody tr')]
      const total = (column: number) => rows.reduce((value, row) => {
        return value + Number(row.querySelectorAll('td')[column].textContent!.replaceAll(',', ''))
      }, 0)
      expect([total(0), total(1)]).toEqual([walk, bike])
    }
    if (code === '47') expect(doc.querySelector('#municipalities')?.textContent).toContain('市区町村不明')
    expect(doc.querySelector('a[href^="https://www.npa.go.jp/"]')).toBeTruthy()
    const schema = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!)
    expect(schema.url).toBe(absoluteUrl(path))
    expect(schema.breadcrumb.itemListElement.at(-1).item).toBe(schema.url)
    const validCodes = new Set([...areas.towns, ...areas.cities].map(area => area.code))
    const towns = [...doc.querySelectorAll<HTMLAnchorElement>('a[href*="municipality="]')]
    expect(towns.length).toBeGreaterThan(0)
    for (const a of towns) {
      const { area } = readExplorerState(new URL(a.getAttribute('href')!, absoluteUrl('/')).searchParams)
      expect(area.prefecture).toBe(code)
      expect(validCodes.has(area.municipality)).toBe(true)
    }
  })

  it.each(['00', '1', '48', '13101', 'jp', '../13'])('存在しないコード %s に他地域のデータを出さない', async code => {
    await expect(Page(paramsFor(code))).rejects.toThrow('NOT_FOUND')
    await expect(generateMetadata(paramsFor(code))).rejects.toThrow('NOT_FOUND')
  })
})
