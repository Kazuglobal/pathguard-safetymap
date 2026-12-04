import 'server-only'

import { Redis } from '@upstash/redis'

const COOLDOWN_SECONDS = 60 * 60

export async function claimContentNotification(
  type: 'news' | 'magazine',
  slug: string,
): Promise<'claimed' | 'duplicate' | 'unavailable'> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim()
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  const namespace = process.env.RATE_LIMIT_NAMESPACE?.trim()
    || (process.env.NODE_ENV === 'production' ? 'production' : 'local')
  if (!url || !token || !/^[a-z0-9][a-z0-9:_-]*$/i.test(namespace)) return 'unavailable'

  const key = `push:content-cooldown:${JSON.stringify([namespace, type, slug])}`
  try {
    const redis = new Redis({ url, token, retry: false, signal: AbortSignal.timeout(5_000) })
    const result = await redis.set(key, 1, { nx: true, ex: COOLDOWN_SECONDS })
    if (result === 'OK') return 'claimed'
    if (result === null) return 'duplicate'
  } catch {
    // A timed-out write may have committed. Do not send unless Redis confirms the claim.
  }
  return 'unavailable'
}
