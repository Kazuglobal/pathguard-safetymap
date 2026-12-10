import 'server-only'

import { readBoundedJsonObject } from '@/lib/read-bounded-json'
import { parseXRoadQuery } from './xroad-query'

const XROAD_UPSTREAM = 'https://api.jartic-open-traffic.org/geoserver'
const XROAD_TIMEOUT_MS = 10_000
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024

export class XRoadUpstreamError extends Error {
  constructor(readonly status: number) {
    super('xROAD upstream returned an HTTP error')
  }
}

export async function fetchXRoadUpstream(params: URLSearchParams) {
  const query = parseXRoadQuery(params)
  if (!query) return null

  const url = new URL(XROAD_UPSTREAM)
  url.search = query.toString()
  const signal = AbortSignal.timeout(XROAD_TIMEOUT_MS)
  const response = await fetch(url.toString(), {
    headers: { Accept: 'application/json' },
    redirect: 'error',
    cache: 'no-store',
    signal,
  })
  if (!response.ok) {
    void response.body?.cancel().catch(() => {})
    throw new XRoadUpstreamError(response.status >= 400 && response.status <= 599 ? response.status : 502)
  }

  const result = await readBoundedJsonObject(response, MAX_RESPONSE_BYTES)
  signal.throwIfAborted()
  if (!result.ok || result.data.type !== 'FeatureCollection' || !Array.isArray(result.data.features)) {
    void response.body?.cancel().catch(() => {})
    throw new XRoadUpstreamError(502)
  }
  return result.data
}
