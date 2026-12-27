import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ list: vi.fn(), remove: vi.fn(), markNotified: vi.fn(), send: vi.fn(), setVapid: vi.fn() }))
vi.mock('@/lib/db/repos/push.repo', () => ({
  listPushSubscriptions: mocks.list,
  deletePushSubscriptionById: mocks.remove,
  markPushSubscriptionsNotified: mocks.markNotified,
}))
vi.mock('web-push', () => ({ default: { sendNotification: mocks.send, setVapidDetails: mocks.setVapid } }))

describe('web-push with D1 subscriptions', () => {
  it('近傍の条件を端末別に適用し、ルートIDを配信データに渡さない。週次は初期状態で配信しない', async () => {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'public'
    process.env.VAPID_PRIVATE_KEY = 'private'
    mocks.send.mockClear().mockResolvedValue(undefined)
    const base = { userId: 'u', p256dh: 'p', auth: 'a', lastNotifiedAt: null }
    mocks.list.mockResolvedValue([
      { ...base, id: 'a', endpoint: 'https://push/a', notificationPreferences: { report_filter: { routeIds: ['private-route'] } } },
      { ...base, id: 'b', endpoint: 'https://push/b', notificationPreferences: { report_filter: { routeIds: ['different'] } } },
    ])
    const { sendPushToUser } = await import('@/lib/web-push')
    const { buildDangerReportPushPayload } = await import('@/lib/notifications/builders')
    const payload = buildDangerReportPushPayload({ dangerType: 'traffic', reportId: 'report' })
    await expect(sendPushToUser('u', payload, 'danger_reports', { routeIds: ['private-route'], dangerType: 'traffic' })).resolves.toBe(1)
    expect(mocks.send.mock.calls[0][0].endpoint).toBe('https://push/a')
    expect(mocks.send.mock.calls[0][1]).not.toContain('private-route')
    await expect(sendPushToUser('u', payload, 'weekly_digest')).resolves.toBe(0)
    mocks.send.mockClear()
    mocks.markNotified.mockClear()
  })

  beforeEach(() => vi.resetModules())

  it('filters disabled preferences and sends enabled subscriptions', async () => {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'public'
    process.env.VAPID_PRIVATE_KEY = 'private'
    mocks.list.mockResolvedValue([
      { id: 's1', userId: 'u1', endpoint: 'https://push/1', p256dh: 'p', auth: 'a', notificationPreferences: { danger_reports: false }, lastNotifiedAt: null, prefecture: null },
      { id: 's2', userId: 'u1', endpoint: 'https://push/2', p256dh: 'p', auth: 'a', notificationPreferences: { danger_reports: true }, lastNotifiedAt: null, prefecture: null },
    ])
    mocks.send.mockResolvedValue(undefined)
    mocks.markNotified.mockResolvedValue(undefined)
    const { sendPushToUser } = await import('@/lib/web-push')
    await expect(sendPushToUser('u1', { title: '危険', body: '注意' }, 'danger_reports')).resolves.toBe(1)
    expect(mocks.send).toHaveBeenCalledTimes(1)
    // 配信できた購読だけに時刻を残す(保持期間の掃除で、配信が続いている購読を消さないため)
    expect(mocks.markNotified).toHaveBeenCalledWith({ kind: 'service' }, ['s2'], expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/))
  })

  it('配信した時刻を残せなくても、送れた数はそのまま返す', async () => {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'public'
    process.env.VAPID_PRIVATE_KEY = 'private'
    mocks.list.mockResolvedValue([
      { id: 's3', userId: 'u2', endpoint: 'https://push/3', p256dh: 'p', auth: 'a', notificationPreferences: {}, lastNotifiedAt: null, prefecture: null },
    ])
    mocks.send.mockResolvedValue(undefined)
    mocks.markNotified.mockRejectedValue(new Error('D1 unavailable'))
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { sendPushToUser } = await import('@/lib/web-push')

    await expect(sendPushToUser('u2', { title: '危険', body: '注意' }, 'danger_reports')).resolves.toBe(1)
    expect(error).toHaveBeenCalledWith('web-push.recordDeliveries', {
      name: 'OperationError', message: 'Server operation failed',
    })
    error.mockRestore()
  })

  it('配信失敗時は原因の分類だけを記録する', async () => {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'public'
    process.env.VAPID_PRIVATE_KEY = 'private'
    const endpoint = 'https://push.example.test/private-subscription'
    mocks.send.mockRejectedValue(Object.assign(new Error(`quota exceeded for ${endpoint}`), {
      statusCode: 429,
      endpoint,
      body: 'private-response-body',
    }))
    const { sendPushNotification } = await import('@/lib/web-push')
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      await expect(sendPushNotification({
        id: 's1', user_id: 'u1', endpoint, p256dh: 'p', auth: 'a',
        notification_preferences: {}, last_notified_at: null,
      }, { title: '危険', body: '注意' })).resolves.toEqual({ success: false })
      expect(error.mock.calls).toEqual([['web-push.sendNotification', {
        name: 'RateLimitError', message: 'Upstream quota or rate limit reached', status: 429,
      }]])
    } finally {
      error.mockRestore()
    }
  })

  it('removes expired subscriptions after a 410 response', async () => {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'public'
    process.env.VAPID_PRIVATE_KEY = 'private'
    mocks.send.mockRejectedValue({ statusCode: 410 })
    const { sendPushNotification } = await import('@/lib/web-push')
    await expect(sendPushNotification({
      id: 's1', user_id: 'u1', endpoint: 'https://push/1', p256dh: 'p', auth: 'a',
      notification_preferences: {}, last_notified_at: null,
    }, { title: '危険', body: '注意' })).resolves.toEqual({ success: false, removed: true })
    expect(mocks.remove).toHaveBeenCalledWith({ kind: 'service' }, 's1')
  })
})
