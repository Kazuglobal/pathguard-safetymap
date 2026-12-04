// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  checkApiRateLimit: vi.fn(),
}))

vi.mock('@/lib/supabase-server', () => ({
  createServerClient: async () => ({ auth: { getUser: mocks.getUser } }),
}))

vi.mock('@/lib/upstash-rate-limiter', () => ({
  checkApiRateLimit: mocks.checkApiRateLimit,
  rateLimitedResponse: () => new Response(null, { status: 429 }),
}))

import { GET } from '@/app/api/xroad-proxy/route'

const collection = { type: 'FeatureCollection', features: [] }
const roadFilter = `"道路種別"=3 AND "時間コード"=202602281230 AND BBOX("ジオメトリ",139,35.1,139.5,35.3,'EPSG:4326')`
const canonicalFilter = `道路種別=3 AND 時間コード=202602281230 AND BBOX(ジオメトリ,139,35.1,139.5,35.3,'EPSG:4326')`
const roadQuery = { typeNames: 't_travospublic_measure_5m', cql_filter: roadFilter }
const trafficQuery = {
  typeName: 'jartic:traffic_5min_fix',
  MSTRKCODE: '1010013,1010025',
  YYYYMMDDHHMM_FROM: '202608190800',
  YYYYMMDDHHMM_TO: '202608191200',
}

function request(query: URLSearchParams | Record<string, string> = roadQuery) {
  return new Request(`http://localhost/api/xroad-proxy?${new URLSearchParams(query)}`)
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null })
  mocks.checkApiRateLimit.mockResolvedValue({ success: true })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('xROAD proxy', () => {
  it.each([
    { service: 'WMS' },
    { version: '1.1.0' },
    { request: 'GetCapabilities' },
    { outputFormat: 'csv' },
    { exceptions: 'text/html' },
    { srsName: 'EPSG:3857' },
    { bbox: '139,35,140,36' },
    { count: '5001' },
    { maxFeatures: '0' },
    { maxFeatures: '5', count: '5' },
    { typeName: 't_travospublic_measure_5m' },
    { typeNames: 'unsupported-layer' },
    { cql_filter: '' },
  ])('rejects an unsupported road request %#', async (invalidQuery) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    expect((await GET(request({ ...roadQuery, ...invalidQuery }))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each(['request', 'cql_filter', 'typeNames'])('rejects duplicate %s', async (key) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const params = new URLSearchParams({ ...roadQuery, request: 'GetFeature' })
    params.append(key, params.get(key)!)

    expect((await GET(request(params))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    { YYYYMMDDHHMM_FROM: 'invalid' },
    { YYYYMMDDHHMM_FROM: '202608191300' },
    { YYYYMMDDHHMM_TO: '' },
    { YYYYMMDDHH_FROM: '2026081908' },
    { MSTRKCODE: '10100123' },
    { MSTRKCODE: '1010013\n' },
    { PLACE_NAME: '北海道' },
    { MSTRKCODE: '' },
  ])('rejects an unsupported traffic request %#', async (invalidQuery) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    expect((await GET(request({ ...trafficQuery, ...invalidQuery }))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([roadFilter, canonicalFilter])('sends only a canonical road request to the fixed upstream (%s)', async (cqlFilter) => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(collection))
    vi.stubGlobal('fetch', fetchMock)

    const response = await GET(request({ ...roadQuery, cql_filter: cqlFilter, maxFeatures: '50', other: 'not-forwarded' }))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(collection)

    const [calledUrl, options] = fetchMock.mock.calls[0] as [string, RequestInit]
    const url = new URL(calledUrl)
    expect(url.origin + url.pathname).toBe('https://api.jartic-open-traffic.org/geoserver')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      ...roadQuery,
      cql_filter: canonicalFilter,
      count: '50',
      service: 'WFS',
      version: '2.0.0',
      request: 'GetFeature',
      outputFormat: 'application/json',
      exceptions: 'application/json',
      srsName: 'EPSG:4326',
    })
    expect(options.redirect).toBe('error')
    expect(options.signal).toBeInstanceOf(AbortSignal)
  })

  it.each([
    trafficQuery,
    {
      typeNames: 'jartic:traffic_60min_fix',
      MESHCODE: '6441-40-76',
      YYYYMMDDHH_FROM: '2026081908',
      YYYYMMDDHH_TO: '2026081912',
    },
    {
      typeName: 'jartic:traffic_5min_fix',
      PLACE_NAME: '道央自動車道・札幌JCT-札幌南IC（上り）',
      YYYYMMDDHHMM_FROM: '202608190800',
      YYYYMMDDHHMM_TO: '202608191200',
    },
  ])('supports one valid selector for traffic data %#', async (params) => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(collection))
    vi.stubGlobal('fetch', fetchMock)
    const { typeName, typeNames, ...selectors } = params

    const result = await GET(request(params))
    expect(result.status).toBe(200)
    expect(Object.fromEntries(new URL(fetchMock.mock.calls[0][0]).searchParams)).toMatchObject({
      ...selectors,
      typeName: typeName ?? typeNames,
      count: '5000',
    })
  })

  it('rejects unauthenticated and rate-limited calls before the upstream request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: null })
    expect((await GET(request())).status).toBe(401)
    expect(mocks.checkApiRateLimit).not.toHaveBeenCalled()

    mocks.checkApiRateLimit.mockResolvedValueOnce({ success: false })
    expect((await GET(request())).status).toBe(429)
    expect(mocks.checkApiRateLimit).toHaveBeenCalledWith('xroad-proxy:user-1')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects an oversized response based on the stream, even without Content-Length', async () => {
    const cancelled = vi.fn()
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(8 * 1024 * 1024 + 1))
      },
      cancel: cancelled,
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(stream)))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect((await GET(request())).status).toBe(502)
    expect(cancelled).toHaveBeenCalled()
  })

  it('returns a generic message for an upstream HTTP error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('upstream detail', { status: 503 })))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const response = await GET(request())
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'xROAD APIでエラーが発生しました' })
  })
})
