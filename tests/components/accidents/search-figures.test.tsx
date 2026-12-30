import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import MapPage, { metadata as mapMetadata } from '@/app/accidents/page'
import Guide, { metadata as guideMetadata } from '@/app/lp/school-route-safety/page'
import sitemap from '@/app/sitemap'
import { weekdayCounts } from '@/lib/accidents/weekday-towns'
import { absoluteUrl } from '@/lib/seo'

vi.mock('@/components/accidents/explorer', () => ({ default: () => null }))

it.each([
  ['/accidents', MapPage, mapMetadata, '全国の人身事故'],
  ['/lp/school-route-safety', Guide, guideMetadata, '架空の通学路'],
] as const)('%s は本文の画像と、構造化データ・共有カード・サイトマップの画像が一致する', (path, Page, metadata, subject) => {
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(<Page />), 'text/html')
  const img = doc.querySelector('figure img')!
  expect(img).toBeTruthy()
  const src = img.getAttribute('src')!
  const alt = img.getAttribute('alt')!
  expect(alt).toContain(subject)
  expect(src).toMatch(/^\/images\/.+\.png$/)
  const png = readFileSync(`public${src}`)
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  expect(width).toBeGreaterThanOrEqual(1200)
  expect(img.getAttribute('width')).toBe(String(width))
  expect(img.getAttribute('height')).toBe(String(height))
  const schema = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!)
  expect(schema.primaryImageOfPage).toMatchObject({ '@type': 'ImageObject', contentUrl: absoluteUrl(src), width, height })
  expect(metadata.openGraph).toMatchObject({ images: [{ url: src, alt, width, height }] })
  expect(metadata.twitter).toMatchObject({ images: [{ url: src, alt }] })
  const entry = sitemap().find(row => row.url === absoluteUrl(path))
  expect(entry?.images).toEqual([absoluteUrl(src)])
  expect(entry?.lastModified).toBe(schema.dateModified)
  expect(schema.dateModified).toBe(doc.querySelector('time')?.dateTime)
})

it('全国の分布図・凡例とCSVは、朝と午後をそれぞれ1回だけ数える', () => {
  const doc = new DOMParser().parseFromString(renderToStaticMarkup(<MapPage />), 'text/html')
  const figure = doc.querySelector('section[aria-labelledby="weekday-summary"] #weekday-distribution')!
  expect(figure).toBeTruthy()
  expect(doc.querySelector(`header a[href="#${figure.id}"]`)).toBeTruthy()
  const file = figure.querySelector('a[download]')!.getAttribute('href')
  const schema = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!)
  const dataset = schema.hasPart
  expect(dataset['@type']).toBe('Dataset')
  expect(dataset.url).toBe(schema.url + '#' + figure.id)
  expect(figure.textContent).toContain(dataset.name)
  expect(figure.textContent).toContain(dataset.description)
  expect(figure.querySelector(`a[href="${dataset.citation}"]`)).toBeTruthy()
  expect(dataset.image).toBe(schema.primaryImageOfPage.contentUrl)
  expect(dataset.distribution.contentUrl).toBe(absoluteUrl(file!))
  const lines = readFileSync(`public${file}`, 'utf8').trim().split('\n').slice(1)
  const rows = lines.map(line => line.split(',').slice(0, 4).map(Number))
  const { morning, afternoon } = weekdayCounts('jp').all
  expect(new Set(rows.map(([west, south]) => [west, south].join('/'))).size).toBe(rows.length)
  expect(rows.reduce((n, r) => n + r[2], 0)).toBe(morning)
  expect(rows.reduce((n, r) => n + r[3], 0)).toBe(afternoon)
  expect(figure.textContent).toContain((morning + afternoon).toLocaleString('ja-JP'))
  expect(figure.textContent).toContain('7,335区画')
  expect(figure.textContent).toContain('29.6%')
  const bands = [...figure.querySelectorAll('tbody tr')].map(tr =>
    [...tr.querySelectorAll('td')].map(td => Number(td.textContent!.replaceAll(',', ''))))
  const sums = rows.map(row => row[2] + row[3])
  const limits = [1, 10, 100, 500, 1000, Infinity]
  expect(bands).toEqual(limits.slice(0, -1).map((min, i) => {
    const hits = sums.filter(n => n >= min && n < limits[i + 1])
    return [hits.length, hits.reduce((total, n) => total + n, 0)]
  }))
})
