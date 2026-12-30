import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import Page, { generateMetadata, generateStaticParams } from '@/app/accidents/prefectures/[code]/page'
import NationalReport, { metadata as nationalMetadata } from '@/app/accidents/prefectures/page'
import { PrefectureLinks } from '@/components/accidents/prefecture-links'
import sitemap from '@/app/sitemap'
import { parseAreaIndex } from '@/lib/accidents/areas'
import { readExplorerState } from '@/lib/accidents/explorer-url'
import { placeSubtitle, placeTitle } from '@/lib/accidents/place-text'
import { ACCIDENT_PLACES_META, DEFAULT_FILTERS, accidentOf, parsePlaceFile, rankPlaces } from '@/lib/accidents/places'
import { ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { schoolRouteSources, sourceForArea } from '@/lib/accidents/school-route-sources'
import { WEEKDAY_CSV, weekdayHours } from '@/lib/accidents/weekday-hours'
import { WEEKDAY_TOWNS_CSV, weekdayCounts } from '@/lib/accidents/weekday-towns'
import { NATIONAL_HOURS, TOWN_PREFECTURES, TOWN_YEARS, countText, sum } from '@/lib/lp-town'
import { absoluteUrl } from '@/lib/seo'

vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))

const read = (file: string) => JSON.parse(readFileSync(`public/data/accidents/${file}.json`, 'utf8'))
const areas = parseAreaIndex(read('areas'))
const paramsFor = (code: string) => ({ params: Promise.resolve({ code }) })

function checkWeekdays(doc: Document, code = 'jp') {
  const hours = weekdayHours(code)
  const rows = [...doc.querySelectorAll('#weekday tbody tr')]
  expect(rows.map(row => row.querySelector('th')?.textContent)).toEqual(['7時台', '8時台', '14時台', '15時台', '16時台'])
  for (const [index, hour] of [7, 8, 14, 15, 16].entries()) {
    expect([...rows[index].querySelectorAll('td')].map(cell => Number(cell.textContent!.replaceAll(',', '')))).toEqual(hours[hour])
  }
  const totals = weekdayCounts(code)
  expect([...doc.querySelectorAll('#weekday tfoot td')].map(cell => Number(cell.textContent!.replaceAll(',', ''))))
    .toEqual([totals.all.morning, totals.pedestrian.morning, totals.bicycle.morning,
      totals.all.afternoon, totals.pedestrian.afternoon, totals.bicycle.afternoon])
  expect(doc.querySelector('a[href="#weekday"]')).toBeTruthy()
  expect(doc.querySelector('#weekday')?.textContent).toContain('全年齢')
  expect(doc.querySelector(`a[href="${WEEKDAY_CSV}"][download]`)).toBeTruthy()
  expect(doc.querySelector(`a[href="${WEEKDAY_TOWNS_CSV}"][download]`)).toBeTruthy()
  const schema = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!)
  expect(schema.dateModified).toBe(doc.querySelector('time')?.dateTime)
  expect(sitemap().find(item => item.url === schema.url)?.lastModified).toBe(schema.dateModified)
  return schema
}

const nameSources = ['https://www.openstreetmap.org/copyright', 'https://www.e-stat.go.jp/gis']

function checkIntersections(doc: Document, code: string) {
  expect(doc.querySelector('nav a[href="#intersections"]')).toBeTruthy()
  const section = doc.getElementById('intersections')!
  expect(section.textContent).toContain('全年齢')
  expect(section.textContent).toContain('交通量')
  for (const url of [ACCIDENT_SOURCE, ...nameSources]) expect(section.querySelector(`a[href="${url}"]`)).toBeTruthy()
  const file = parsePlaceFile(read('regions/' + code))
  const filters = { ...DEFAULT_FILTERS, scope: 'intersection' } as const
  const ranked = rankPlaces(file.places, filters)
  const expected = ranked.filter(item => item.count >= ranked[2].count)
  const rows = [...section.querySelectorAll('tbody tr')]
  expect(rows).toHaveLength(expected.length)
  rows.forEach((row, i) => {
    const { place, count } = expected[i]
    const link = row.querySelector('th a')!
    expect(link.textContent).toContain(placeTitle(place))
    expect(row.textContent).toContain(placeSubtitle(place))
    const params = new URL(link.getAttribute('href')!, absoluteUrl('/'))
    expect(params.pathname).toBe('/accidents')
    const prefecture = place.area.code.slice(0, 2)
    expect(readExplorerState(params.searchParams)).toEqual({
      area: { prefecture, municipality: '' }, filters, placeId: place.id,
    })
    // 全国の表も、前回閲覧した町に復帰しないよう都道府県を指定する。リンク先で見える上位に入ること。
    const target = code === 'jp' ? rankPlaces(parsePlaceFile(read('regions/' + prefecture)).places, filters) : ranked
    expect(target.slice(0, ACCIDENT_PLACES_META.regionTop).find(item => item.place.id === place.id)?.count).toBe(count)
    const records = Array.from(place.records, accidentOf)
    const during = (start: number, end: number) => records.filter(r => !r.dayOff && r.hour >= start && r.hour < end).length
    if (code !== 'jp') {
      const source = sourceForArea(prefecture, place.area)
      expect(source, place.area.name).toBeDefined()
      expect(doc.querySelector(`#school-route a[href="${source!.url}"]`)).toBeTruthy()
    }
    if (i === 0) {
      const summary = section.querySelector('p')!.textContent
      expect(summary).toContain(placeTitle(place))
      expect(summary).toContain(count + '件')
      expect(summary).toContain('平日の朝は' + during(7, 9) + '件、午後は' + during(14, 17) + '件')
    }
    expect([...row.querySelectorAll('td')].map(cell => Number(cell.textContent)))
      .toEqual([count, during(7, 9), during(14, 17)])
  })
}

describe('都道府県別の交通事故統計', () => {
  it('全国の都道府県別と時間帯別の合計は一致し、全47地域への直接リンクがある', async () => {
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(await NationalReport()), 'text/html')
    const path = '/accidents/prefectures'
    expect(nationalMetadata.alternates?.canonical).toBe(path)
    expect(sitemap().filter(entry => entry.url === absoluteUrl(path))).toHaveLength(1)
    expect([...doc.querySelectorAll('#regions a')].map(a => a.getAttribute('href')))
      .toEqual(TOWN_PREFECTURES.map(({ code }) => `${path}/${code}`))
    expect(doc.querySelectorAll('#hourly tbody tr')).toHaveLength(24)
    checkIntersections(doc, 'jp')
    const schema = checkWeekdays(doc)
    expect(schema.citation).toEqual([ACCIDENT_SOURCE, ...nameSources])
    const datasets = schema.hasPart
    expect(datasets).toHaveLength(2)
    for (const [i, csv] of [WEEKDAY_CSV, WEEKDAY_TOWNS_CSV].entries()) {
      const dataset = datasets[i]
      expect(dataset['@type']).toBe('Dataset')
      expect(dataset.citation).toBe(ACCIDENT_SOURCE)
      expect(doc.body.textContent).toContain(`CSV更新日 ${dataset.dateModified.replaceAll('-', '/')}`)
      expect(dataset.distribution.contentUrl).toBe(absoluteUrl(csv))
      const section = doc.getElementById(new URL(dataset.url).hash.slice(1))
      expect(section?.textContent).toContain(dataset.name)
      expect(section?.textContent).toContain(dataset.description)
      expect(section?.querySelector(`a[href="${csv}"][download]`)).toBeTruthy()
    }
    expect(doc.querySelectorAll('table')).toHaveLength(4)
    for (const table of doc.querySelectorAll('#regions table, #hourly table')) {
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
    checkWeekdays(doc, code)
    checkIntersections(doc, code)
    expect(doc.querySelectorAll('table')).toHaveLength(5)
    expect(doc.querySelector('a[href="#weekday-towns"]')).toBeTruthy()
    const townRows = [...doc.querySelectorAll('#weekday-towns tbody')]
    const allDays = [...doc.querySelectorAll('#municipalities tbody tr')]
    expect(townRows.map(row => row.querySelector('th')?.textContent)).toEqual(allDays.map(row => row.querySelector('th')?.textContent))
    const codes = allDays.map(row => {
      const href = row.querySelector('th a')?.getAttribute('href')
      return href ? new URL(href, absoluteUrl('/')).searchParams.get('municipality') : code + '-unknown'
    })
    expect(townRows.map(row => row.id)).toEqual(codes.map(id => 'weekday-' + id))
    expect(townRows.map(row => row.querySelector('th a')?.getAttribute('href'))).toEqual(codes.map(id => '#weekday-' + id))
    const cities = areas.cities.filter(city => city.code.startsWith(code) && city.code !== '22130')
    const summaries = [...doc.querySelectorAll('#weekday-towns dl > div')]
    expect(summaries.map(row => row.id)).toEqual(cities.map(city => 'weekday-' + city.code))
    cities.forEach((city, i) => {
      const row = summaries[i]
      const subtotal = weekdayCounts(city.code)
      expect(row.querySelector('dt a')?.getAttribute('href')).toEqual('#' + row.id)
      expect(row.querySelector('dt')?.textContent).toContain(city.name)
      expect([...row.querySelectorAll('dd')].map(item => item.textContent)).toEqual(
        (['morning', 'afternoon'] as const).map((time, index) =>
          `${index === 0 ? '朝' : '午後'}${countText(subtotal.all[time])}（歩行者${countText(subtotal.pedestrian[time])}、自転車${countText(subtotal.bicycle[time])}）`),
      )
    })
    const counts = weekdayCounts(code)
    for (const [i, time] of (['morning', 'afternoon'] as const).entries()) {
      const totals = [0, 0, 0]
      for (const group of townRows) {
        group.querySelectorAll('tr')[i].querySelectorAll('td').forEach((td, j) => {
          totals[j] += Number(td.textContent!.replaceAll(',', ''))
        })
      }
      expect(totals).toEqual([counts.all[time], counts.pedestrian[time], counts.bicycle[time]])
    }
    for (const table of doc.querySelectorAll('#municipalities table, #hourly table')) {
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
    const urls = schoolRouteSources(code).map(item => item.url)
    expect(doc.querySelector('nav a[href="#school-route"]')).toBeTruthy()
    const comparisons = [...doc.querySelectorAll('#school-route [aria-label$="の通学路資料と事故統計"]')]
    expect(comparisons).toHaveLength(urls.length)
    for (const [index, source] of schoolRouteSources(code).entries()) {
      const item = comparisons[index]
      expect(item.getAttribute('aria-label')).toBe(source.name + 'の通学路資料と事故統計')
      const links = [...item.querySelectorAll('a')]
      expect(links.map(a => a.getAttribute('href'))).toEqual([
        source.url, `/accidents?prefecture=${code}&municipality=${source.code}`, '#weekday-' + source.code,
      ])
      expect(links[0].textContent).toBe(source.name + 'の' + source.label)
      expect(doc.getElementById('weekday-' + source.code)?.textContent).toContain(source.name)
    }
    const report = 'https://www.mext.go.jp/content/20260626-mxt_kyousei01-000050701-03.pdf'
    const section = doc.querySelector('#school-route')!
    expect(section.textContent).toContain('2026年3月末')
    expect(section.textContent).toContain('暫定対策')
    expect(section.querySelector('a[href="/lp/school-route-safety#inspection-status"]')).toBeTruthy()
    if (code === '14') {
      for (const n of ['5,141か所', '5,121か所', '20か所']) expect(section.textContent).toContain(n)
    }
    expect(schema.citation).toEqual([ACCIDENT_SOURCE, ...urls, report, ...nameSources])
    expect([...doc.querySelectorAll('#school-route a[href^="https://"]')].map(a => a.getAttribute('href')))
      .toEqual([...urls, report, ACCIDENT_SOURCE])
    for (const time of ['morning', 'afternoon']) {
      const href = doc.querySelector(`#weekday a[href*="time=${time}"]`)?.getAttribute('href')
      expect(href).toBe(`/accidents?prefecture=${code}&time=${time}`)
    }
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
