// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  scrubBreadcrumbUrls,
  scrubEventUrls,
  scrubReplayFrameUrls,
  scrubSpanUrls,
  stripUrlQuery,
} from '@/lib/sentry/scrub-urls'

const GEOCODE = 'https://path-guardian.com/api/mapbox/geocode?query=東京都新宿区西新宿2-8-1&country=jp'

describe('Sentry に送る URL からクエリを落とす(UIUX改装 項目60)', () => {
  it('? と # 以降を落とす(住所の検索語・地図の表示範囲を送らない)', () => {
    expect(stripUrlQuery(GEOCODE)).toBe('https://path-guardian.com/api/mapbox/geocode')
    expect(stripUrlQuery('/api/reports?minLat=35.68&maxLat=35.69#x')).toBe('/api/reports')
    expect(stripUrlQuery('/map')).toBe('/map')
  })

  it('通信・ページの移動のパンくず', () => {
    expect(scrubBreadcrumbUrls({ category: 'fetch', data: { method: 'GET', url: GEOCODE, status_code: 200 } }))
      .toEqual({ category: 'fetch', data: { method: 'GET', url: 'https://path-guardian.com/api/mapbox/geocode', status_code: 200 } })
    expect(scrubBreadcrumbUrls({ category: 'navigation', data: { from: '/map?lat=35.68', to: '/routes?id=1' } }).data)
      .toEqual({ from: '/map', to: '/routes' })
  })

  it('処理時間の記録(span)の説明と data', () => {
    const span = scrubSpanUrls({ description: `GET ${GEOCODE}`, data: { url: GEOCODE, 'http.query': 'query=東京都', 'http.method': 'GET' } })
    expect(span).toEqual({ description: 'GET https://path-guardian.com/api/mapbox/geocode', data: { url: 'https://path-guardian.com/api/mapbox/geocode', 'http.method': 'GET' } })
  })

  it('エラーのイベント(ページの URL・クエリ・パンくず・span・録画の URL の一覧)', () => {
    const event = scrubEventUrls({
      request: { url: 'https://path-guardian.com/map?lat=35.68&lng=139.76', query_string: 'lat=35.68&lng=139.76' },
      breadcrumbs: [{ category: 'xhr', data: { url: GEOCODE } }],
      spans: [{ description: `GET ${GEOCODE}`, data: {}, span_id: 's', trace_id: 't', start_timestamp: 0 }],
      urls: ['https://path-guardian.com/map?lat=35.68'],
    } as Parameters<typeof scrubEventUrls>[0])

    expect(event.request).toEqual({ url: 'https://path-guardian.com/map' })
    expect(event.breadcrumbs?.[0]?.data?.url).toBe('https://path-guardian.com/api/mapbox/geocode')
    expect(event.spans?.[0]?.description).toBe('GET https://path-guardian.com/api/mapbox/geocode')
    expect((event as { urls?: string[] }).urls).toEqual(['https://path-guardian.com/map'])
  })

  it('Referer・メッセージ・例外の文・trace の data・http.target など、項目の名前によらず URL のクエリを落とす', () => {
    const event = scrubEventUrls({
      request: { url: 'https://path-guardian.com/routes', headers: { Referer: `${GEOCODE}`, 'User-Agent': 'x' } },
      message: `fetch failed: ${GEOCODE}`,
      exception: { values: [{ type: 'TypeError', value: 'Failed to fetch /api/reports?minLat=35.68&maxLat=35.69' }] },
      contexts: { trace: { trace_id: 't', span_id: 's', data: { 'http.target': '/api/mapbox/geocode?query=西新宿2-8-1' } } },
    } as Parameters<typeof scrubEventUrls>[0])

    expect(event.request?.headers).toEqual({ Referer: 'https://path-guardian.com/api/mapbox/geocode', 'User-Agent': 'x' })
    expect(event.message).toBe('fetch failed: https://path-guardian.com/api/mapbox/geocode')
    expect(event.exception?.values?.[0]?.value).toBe('Failed to fetch /api/reports')
    expect(event.contexts?.trace?.data).toEqual({ 'http.target': '/api/mapbox/geocode' })
    expect(scrubBreadcrumbUrls({ category: 'console', message: `GET ${GEOCODE} 500` }).message).toBe('GET https://path-guardian.com/api/mapbox/geocode 500')
    // URL でない「?」はそのまま
    expect(scrubBreadcrumbUrls({ message: 'もう一度ためしますか?' }).message).toBe('もう一度ためしますか?')
  })

  it('入れ子の値(コンソールのパンくずの引数・extra・contexts・例外の mechanism)もたどる', () => {
    const crumb = scrubBreadcrumbUrls({ category: 'console', data: { arguments: ['failed', { url: GEOCODE, nested: [`see ${GEOCODE}`] }] } })
    expect(crumb.data).toEqual({ arguments: ['failed', { url: 'https://path-guardian.com/api/mapbox/geocode', nested: ['see https://path-guardian.com/api/mapbox/geocode'] }] })

    const event = scrubEventUrls({
      extra: { lastRequest: GEOCODE },
      tags: { page: '/map?lat=35.68' },
      contexts: { app: { route: '/routes?id=1' } },
      exception: { values: [{ type: 'Error', value: 'x', mechanism: { type: 'onerror', data: { url: GEOCODE } } }] },
    } as Parameters<typeof scrubEventUrls>[0])
    expect(event.extra).toEqual({ lastRequest: 'https://path-guardian.com/api/mapbox/geocode' })
    expect(event.tags).toEqual({ page: '/map' })
    expect(event.contexts).toEqual({ app: { route: '/routes' } })
    expect(event.exception?.values?.[0]?.mechanism?.data).toEqual({ url: 'https://path-guardian.com/api/mapbox/geocode' })
  })

  it('先頭に / の無いパス・%3F で書いた ?・パスの無い「query=…」も落とす', () => {
    expect(scrubBreadcrumbUrls({ message: 'GET api/reports?minLat=35.68 failed' }).message).toBe('GET api/reports failed')
    expect(scrubBreadcrumbUrls({ message: 'redirect /login%3Fnext=/routes' }).message).toBe('redirect /login')
    expect(scrubBreadcrumbUrls({ message: 'params query=西新宿2-8-1 lat=35.68' }).message).toBe('params [filtered] [filtered]')
  })

  it('Mapbox の API のように、座標や検索語をパスに書く URL も、その部分を落とす', () => {
    const walk = 'https://api.mapbox.com/directions/v5/mapbox/walking/140.47668,36.37093;140.4712,36.3814?geometries=geojson&access_token=pk.x'
    const safe = 'https://api.mapbox.com/directions/v5/mapbox/walking/[filtered]'
    expect(scrubBreadcrumbUrls({ category: 'fetch', data: { method: 'GET', url: walk } }).data).toEqual({ method: 'GET', url: safe })
    expect(scrubSpanUrls({ description: `GET ${walk}`, data: { 'http.url': walk } })).toEqual({ description: `GET ${safe}`, data: { 'http.url': safe } })
    expect(scrubBreadcrumbUrls({ message: `GET https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent('水戸市大工町1-2-3')}.json?country=jp 200` }).message)
      .toBe('GET https://api.mapbox.com/geocoding/v5/mapbox.places/[filtered] 200')
    // 静止画の地図・地点の問い合わせのように、パスの途中に座標を書くもの
    const message = (text: string) => scrubBreadcrumbUrls({ message: text }).message
    expect(message('GET https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/pin-s+f00(140.47668,36.37093)/140.47668,36.37093,15,0/600x400?x=1')).toBe('GET https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/pin-s+f00([filtered])/[filtered],15,0/600x400')
    expect(message('GET https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/tilequery/140.47668,36.37093.json')).not.toMatch(/140\.4|36\.3/)
    // 座標でない数の組は消さない
    expect(message('took 12.5,30 ms at v1.2,3.4')).toBe('took 12.5,30 ms at v1.2,3.4')
    // 地図の見た目・タイルの URL には位置の手がかりがないので、そのまま残す
    expect(scrubBreadcrumbUrls({ message: 'GET https://api.mapbox.com/styles/v1/mapbox/streets-v12' }).message).toBe('GET https://api.mapbox.com/styles/v1/mapbox/streets-v12')
  })

  it('クエリの値にかっこが入っていても、1つの語に URL がいくつあっても、クエリを残さない', () => {
    expect(scrubBreadcrumbUrls({ message: 'GET /api/mapbox/geocode?query=西新宿(2丁目)[8-1]{x} 500' }).message).toBe('GET /api/mapbox/geocode 500')
    expect(scrubBreadcrumbUrls({ message: 'see(https://a.example/x?addr=1,https://b.example/y?lat=2)' }).message).toBe('see(https://a.example/x')
    expect(scrubBreadcrumbUrls({ message: 'oauth code=abc state=xyz proximity=139.7,35.6' }).message).toBe('oauth [filtered] [filtered] [filtered]')
  })

  it('押した部品の記録から、aria-label・title・alt の中身(場所の名前など)を落とす。どの部品かは残す', () => {
    const pin = 'div.mapboxgl-canvas-container > button.pg-accident-pin[aria-label="1番目 水戸駅北口[西]交差点 12件"][type="button"]'
    const scrubbed = 'div.mapboxgl-canvas-container > button.pg-accident-pin[aria-label][type="button"]'
    expect(scrubBreadcrumbUrls({ category: 'ui.click', message: pin }).message).toBe(scrubbed)
    expect(scrubBreadcrumbUrls({ category: 'ui.click', message: 'a > img[title="自宅"][alt="水戸市城南2丁目"]' }).message).toBe('a > img[title][alt]')
    const frame = scrubReplayFrameUrls({ type: 5, timestamp: 0, data: { tag: 'breadcrumb', payload: { category: 'ui.click', message: pin, data: { nodeId: 8 } } } })
    expect(frame.data.payload).toEqual({ category: 'ui.click', message: scrubbed, data: { nodeId: 8 } })
  })

  it('とても長い文字列でも時間をかけずに処理する(先頭だけを残す)', () => {
    const huge = '/'.repeat(500_000)
    const started = Date.now()
    const result = scrubBreadcrumbUrls({ message: huge }).message!
    expect(Date.now() - started).toBeLessThan(500)
    expect(result.length).toBeLessThanOrEqual(8_193)
    const labels = Date.now()
    scrubBreadcrumbUrls({ message: '[alt="'.repeat(100_000) })
    expect(Date.now() - labels).toBeLessThan(500)
  })

  it('エラー時の録画の、通信の記録', () => {
    const frame = scrubReplayFrameUrls({
      type: 5, timestamp: 0,
      data: { tag: 'performanceSpan', payload: { op: 'resource.fetch', description: GEOCODE, data: { method: 'GET' } } },
    })
    expect(frame.data.payload).toEqual({ op: 'resource.fetch', description: 'https://path-guardian.com/api/mapbox/geocode', data: { method: 'GET' } })
  })
})
