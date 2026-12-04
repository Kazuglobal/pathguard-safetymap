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

import { GET } from '@/app/api/xroad/route'

const collection = { type: 'FeatureCollection', features: [] }
const coordinates = 'latitude=35.68&longitude=139.76'
const trafficRange = 'from=202608190800&to=202608191200'
const upstream = 'https://api.jartic-open-traffic.org/geoserver'

function request(method: string, params = '') {
  // The incoming origin never determines where the route fetches.
  return new Request(`https://preview.example.test/api/xroad?method=${method}&${coordinates}&${params}`)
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

describe('xROAD route', () => {
  it.each([
    'from=invalid&to=202608191200',
    'from=202602300800&to=202608191200',
    'from=202608191300&to=202608191200',
    'from=202608190800&from=202608190900&to=202608191200',
  ])('rejects an invalid traffic time range without contacting xROAD', async (range) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    expect((await GET(request('getTrafficData', range))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('queries the upstream traffic layer directly after authorization', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(collection))
    vi.stubGlobal('fetch', fetchMock)

    const response = await GET(request('getTrafficData', trafficRange))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(collection)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const url = new URL(fetchMock.mock.calls[0][0])
    expect(url.origin + url.pathname).toBe(upstream)
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      typeName: 'jartic:traffic_5min_fix',
      MSTRKCODE: '1010013,1010025,1010037',
      YYYYMMDDHHMM_FROM: '202608190800',
      YYYYMMDDHHMM_TO: '202608191200',
    })
    expect(mocks.checkApiRateLimit).toHaveBeenCalledWith('xroad-proxy:user-1')
  })

  it('queries the upstream road layer directly with a validated bounding box', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(collection))
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-08-19T15:02:00Z'))

    const response = await GET(request('getRoadData', 'radius=1200'))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(collection)
    const url = new URL(fetchMock.mock.calls[0][0])
    expect(url.origin + url.pathname).toBe(upstream)
    expect(url.searchParams.get('typeNames')).toBe('t_travospublic_measure_5m')
    expect(url.searchParams.get('cql_filter')).toContain('時間コード=202608192330 AND BBOX(ジオメトリ,')
  })

  it('does not query xROAD before authentication and rate-limit checks pass', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: null })

    expect((await GET(request('getRoadData'))).status).toBe(401)
    expect(mocks.checkApiRateLimit).not.toHaveBeenCalled()

    mocks.checkApiRateLimit.mockResolvedValueOnce({ success: false })
    expect((await GET(request('getRoadData'))).status).toBe(429)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
