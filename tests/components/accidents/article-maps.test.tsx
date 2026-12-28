import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import MagazinePage from '@/app/safe-magazine/[slug]/page'
import { MagazineAccidentMap } from '@/app/safe-magazine/[slug]/magazine-accident-map'
import NewsPage from '@/app/school-route-news/[slug]/page'
import { NewsAccidentMap } from '@/app/school-route-news/[slug]/news-accident-map'
import sitemap from '@/app/sitemap'
import { schoolRouteSources } from '@/lib/accidents/school-route-sources'
import { getAllArticles } from '@/lib/safe-magazine'
import { getAllNewsItems, NEWS_ITEMS } from '@/lib/school-route-news'

const render = async (page: typeof NewsPage | typeof MagazinePage, slug: string) => {
  const html = renderToStaticMarkup(await page({ params: Promise.resolve({ slug }) }))
  return new DOMParser().parseFromString(html, 'text/html')
}

describe('記事から開く交通事故マップ', () => {
  it.each([
    ['shimizu-mikage-new-crosswalk-20261207', '北海道清水町', '01636', '96件'],
    ['shimizucho-fushimi-no-signal-crosswalk-girl-20261203', '静岡県清水町', '22341', '1,409件'],
    ['mifune-ozaka-push-button-signal-20261221', '熊本県御船町', '43441', '129件'],
    ['hamamatsu-johoku-group-commute-hitandrun-arrest-20261217', '静岡県浜松市', '22130', '37,345件'],
  ])('%s の市町村全域から、事件の場所を指定せずに開く', async (slug, name, code, count) => {
    const doc = await render(NewsPage, slug)
    const region = doc.querySelector('aside[aria-label="地域の交通事故統計"]')!
    const prefecture = code.slice(0, 2)
    expect(region?.textContent).toContain(name)
    expect(region.textContent).toContain('2019〜2025年')
    expect(region.textContent).toContain(count)
    expect(region.textContent).toContain('高速道路')
    expect(region.querySelector('a[href^="/accidents?"]')?.getAttribute('href'))
      .toBe(`/accidents?prefecture=${prefecture}&municipality=${code}`)
    expect(region.querySelector(`a[href="/accidents/prefectures/${prefecture}#weekday-${code}"]`)?.textContent).toContain('平日')
    const source = schoolRouteSources(prefecture).find(row => row.code === code)!
    expect(region.querySelector('a[href^="https://"]')?.getAttribute('href')).toBe(source.url)
    expect(region.textContent).toContain(source.name + 'の' + source.label)
    expect(doc.querySelector('article aside[aria-label="地域の交通事故統計"]')).toBeNull()
  })

  it('全国記事には特定の地域の地図を付けない', () => {
    const html = renderToStaticMarkup(<NewsAccidentMap category="infrastructure" location={{ prefecture: '全国' }} />)
    expect(html).toBe('')
  })

  it('区が再編された浜松市では市全体の件数であることを明示する', () => {
    const html = renderToStaticMarkup(<NewsAccidentMap category="accident" location={{ prefecture: '静岡県', city: '浜松市中央区' }} />)
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelector('a[href$="#weekday-22130"]')?.textContent).toContain('浜松市全体')
    expect(doc.querySelector('a[href^="https://"]')?.textContent).toContain('浜松市の')
  })

  it('未掲載の地域に他市の資料を載せない', () => {
    const html = renderToStaticMarkup(<NewsAccidentMap category="accident" location={{ prefecture: '神奈川県', city: '横須賀市' }} />)
    expect(html).toContain('#weekday-14201')
    expect(html).not.toContain('https://')
  })

  it.each([undefined, '清水', '旧清水市', '上益城郡御船町'])('市町村を特定できない場合は県の統計だけを案内する（%s）', city => {
    const html = renderToStaticMarkup(<NewsAccidentMap category="accident" location={{ prefecture: '静岡県', city }} />)
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect([...doc.links].map(a => a.getAttribute('href'))).toEqual(['/accidents/prefectures/22'])
    expect(doc.body.textContent).not.toContain('件')
  })

  it('不審者に関するニュースに事故の地域集計を付けない', async () => {
    const item = NEWS_ITEMS.find(row => row.category === 'suspicious' && row.location.city)!
    const doc = await render(NewsPage, item.slug)
    expect(doc.querySelector('a[href^="/accidents"]')).toBeNull()
    expect(doc.querySelector('a[href="/lp/school-route-safety"]')).not.toBeNull()
  })

  it.each([
    ['school-route-safety-statistics', '/accidents'],
    ['crosswalk-pedestrian-priority-5years', '/accidents?participant=pedestrian'],
    ['bicycle-commute-accident-ranking-2025', '/accidents?participant=bicycle'],
    ['autumn-campaign-bicycle-rules', '/accidents?participant=bicycle'],
    ['elementary-injury-afternoon-hours', '/accidents?time=afternoon'],
    ['sendai-suspicious-person-incident', null],
    ['suspicious-person-statistics', null],
  ])('%s の内容に合う場合だけ条件を指定する', async (slug, url) => {
    const doc = await render(MagazinePage, slug)
    const map = doc.querySelector('aside a[href^="/accidents"]')
    expect(map?.getAttribute('href') ?? null).toBe(url)
    if (url) {
      expect(map?.textContent).toContain('交通事故マップ')
      expect(map?.closest('aside')?.textContent).toContain('全年齢')
      expect(map?.closest('aside')?.textContent).toContain('2019〜2025年')
    }
  })

  it.each(['30kmh-road-identification', 'zone30plus-331-districts', '30kmh-speed-limit-enforced'])(
    '%s では地図が道路の制限速度を示さないことを伝える', async slug => {
      const doc = await render(MagazinePage, slug)
      expect(doc.querySelector('aside a[href="/accidents"]')?.closest('aside')?.textContent)
        .toContain('道路ごとの制限速度は表示されません')
    },
  )

  it('地図や統計を加えたページにだけサイトマップで変更日を反映する', () => {
    const dates = new Map(sitemap().map(entry => [new URL(entry.url).pathname, entry.lastModified]))
    const changed = Date.parse('2026-12-28')
    const news = getAllNewsItems()
    const articles = getAllArticles()
    const latest = (items: { publishedDate: string }[]) => Math.max(...items.map(item => Date.parse(item.publishedDate)))
    expect(dates.get('/landing')).toEqual(new Date(Math.max(latest(news), latest(articles))))
    expect(dates.get('/school-route-news')).toEqual(new Date(Math.max(latest(news), changed)))
    expect(dates.get('/safe-magazine')).toEqual(new Date(Math.max(latest(articles), changed)))
    const pages = [
      ...news.map(item => ({
        item, section: 'school-route-news',
        links: renderToStaticMarkup(<NewsAccidentMap category={item.category} location={item.location} />),
      })),
      ...articles.map(item => ({
        item, section: 'safe-magazine',
        links: renderToStaticMarkup(<MagazineAccidentMap slug={item.slug} />),
      })),
    ]
    for (const { item, section, links } of pages) {
      const published = Date.parse(item.publishedDate)
      expect(dates.get(`/${section}/${item.slug}`), item.slug)
        .toEqual(new Date(links ? Math.max(published, changed) : published))
    }
  })
})
