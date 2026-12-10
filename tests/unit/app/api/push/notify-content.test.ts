import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'

const redisSet = vi.hoisted(() => vi.fn())
vi.mock('@upstash/redis', () => ({
  Redis: class {
    set = redisSet
  },
}))

vi.mock('@/lib/web-push', () => ({
  broadcastPush: vi.fn().mockResolvedValue(5),
}))

import { POST } from '@/app/api/push/notify-content/route'
import { broadcastPush } from '@/lib/web-push'

function makeRequest(body: unknown, secret: string | null = 'test-secret') {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (secret) headers.set('Authorization', `Bearer ${secret}`)
  return new NextRequest('http://localhost/api/push/notify-content', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
}

describe('POST /api/push/notify-content', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    redisSet.mockReset().mockResolvedValue('OK')
    vi.stubEnv('CRON_SECRET', 'test-secret')
    vi.stubEnv('MAINTENANCE_MODE', '')
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example.invalid')
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test-token')
    vi.stubEnv('RATE_LIMIT_NAMESPACE', 'preview:push-test')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('CRON_SECRET認証が通らない場合は401を返す', async () => {
    const res = await POST(makeRequest({ type: 'news', title: 'テスト', slug: 'test-slug' }, 'wrong-secret'))
    expect(res.status).toBe(401)
    expect(redisSet).not.toHaveBeenCalled()
    expect(broadcastPush).not.toHaveBeenCalled()
  })

  it('開発環境でも認証シークレットが未設定の場合は送信しない', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('CRON_SECRET', undefined)
    const res = await POST(makeRequest({ type: 'news', title: 'テスト', slug: 'test-slug' }, null))

    expect(res.status).toBe(401)
    expect(redisSet).not.toHaveBeenCalled()
    expect(broadcastPush).not.toHaveBeenCalled()
  })

  it('ニュース通知を送信する', async () => {
    const res = await POST(makeRequest({ type: 'news', title: 'テスト記事', slug: 'test-slug' }))

    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toEqual({ notified: 5 })
    expect(redisSet).toHaveBeenCalledWith(
      'push:content-cooldown:["preview:push-test","news","test-slug"]',
      1,
      { nx: true, ex: 3600 },
    )
    expect(broadcastPush).toHaveBeenCalledWith(
      expect.objectContaining({ tag: 'news-test-slug' }),
      'news'
    )
  })

  it('マガジン通知を送信する', async () => {
    const res = await POST(makeRequest({ type: 'magazine', title: 'マガジン記事', slug: 'magazine-slug' }))

    expect(res.status).toBe(200)
    expect(broadcastPush).toHaveBeenCalledWith(
      expect.objectContaining({ tag: 'magazine-magazine-slug' }),
      'magazine'
    )
  })

  it.each([
    { environment: 'development', configured: undefined, namespace: 'local' },
    { environment: 'development', configured: '', namespace: 'local' },
    { environment: 'production', configured: '   ', namespace: 'production' },
  ] as const)('名前空間が空の場合は環境別の既定値を使う ($environment, $configured)', async ({ environment, configured, namespace }) => {
    vi.stubEnv('NODE_ENV', environment)
    vi.stubEnv('RATE_LIMIT_NAMESPACE', configured)

    const res = await POST(makeRequest({ type: 'news', title: 'テスト', slug: 'test-slug' }))

    expect(res.status).toBe(200)
    expect(redisSet).toHaveBeenCalledWith(
      `push:content-cooldown:["${namespace}","news","test-slug"]`,
      1,
      { nx: true, ex: 3600 },
    )
  })

  it('無効なtypeで400を返す', async () => {
    const res = await POST(makeRequest({ type: 'invalid', title: 'テスト', slug: 'slug' }))
    expect(res.status).toBe(400)
    expect(redisSet).not.toHaveBeenCalled()
  })

  it('公開URLの別表記を通知キーとして受け付けない', async () => {
    const res = await POST(makeRequest({ type: 'news', title: 'テスト', slug: 'test%2Dslug' }))

    expect(res.status).toBe(400)
    expect(redisSet).not.toHaveBeenCalled()
    expect(broadcastPush).not.toHaveBeenCalled()
  })

  it('同じ通知の同時受付では予約を得た1件だけを送信する', async () => {
    const claims = new Set<string>()
    redisSet.mockImplementation(async (key: string) => {
      if (claims.has(key)) return null
      claims.add(key)
      return 'OK'
    })
    const body = { type: 'news', title: 'テスト', slug: 'test-slug' }
    const responses = await Promise.all([POST(makeRequest(body)), POST(makeRequest(body))])

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 429])
    expect(redisSet).toHaveBeenCalledTimes(2)
    expect(broadcastPush).toHaveBeenCalledTimes(1)
  })

  it('送信の結果が不明になった場合も予約を保持する', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    redisSet.mockResolvedValueOnce('OK').mockResolvedValueOnce(null)
    vi.mocked(broadcastPush).mockRejectedValueOnce(new Error('delivery outcome unknown'))
    const body = { type: 'news', title: 'テスト', slug: 'test-slug' }

    expect((await POST(makeRequest(body))).status).toBe(500)
    expect((await POST(makeRequest(body))).status).toBe(429)
    expect(broadcastPush).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['UPSTASH_REDIS_REST_TOKEN', undefined],
    ['RATE_LIMIT_NAMESPACE', 'invalid namespace'],
  ] as const)('設定が無効な場合に送信を停止する (%s)', async (name, value) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv(name, value)
    const res = await POST(makeRequest({ type: 'news', title: 'テスト', slug: 'test-slug' }))

    expect(res.status).toBe(503)
    expect(redisSet).not.toHaveBeenCalled()
    expect(broadcastPush).not.toHaveBeenCalled()
  })

  it('共有ストアが利用できない場合に送信を停止する', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    redisSet.mockRejectedValueOnce(new Error('cooldown store unavailable'))
    const res = await POST(makeRequest({ type: 'news', title: 'テスト', slug: 'test-slug' }))

    expect(res.status).toBe(503)
    expect(broadcastPush).not.toHaveBeenCalled()
  })
})
