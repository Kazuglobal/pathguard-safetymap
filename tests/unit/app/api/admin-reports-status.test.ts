// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ verify: vi.fn(), update: vi.fn() }))
vi.mock('@/lib/admin-auth', () => ({ verifyAdminRequest: mocks.verify }))
vi.mock('@/lib/admin-reports-service', () => ({
  getReportsWithProfiles: vi.fn(),
  updateReportStatus: mocks.update,
  UnseenReportPhotosError: class extends Error {
    constructor(readonly report: unknown) { super('unseen') }
  },
}))

import { PATCH } from '@/app/api/admin/reports/route'
import { UnseenReportPhotosError } from '@/lib/admin-reports-service'

const patch = (body: unknown) => PATCH(new Request('http://localhost/api/admin/reports', { method: 'PATCH', body: JSON.stringify(body) }) as never)

const updated = { id: 'r-1', status: 'approved', ai_moderation_status: 'needs_review' }

describe('PATCH /api/admin/reports', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.verify.mockResolvedValue({ authorized: true })
    mocks.update.mockResolvedValue(updated)
  })

  it('passes on the photos that the reviewer saw, and answers with the changed report', async () => {
    const response = await patch({ reportId: 'r-1', newStatus: 'approved', seenPhotos: ['/a.webp', '/b.webp'] })
    expect(response.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith('r-1', 'approved', ['/a.webp', '/b.webp'])
    await expect(response.json()).resolves.toEqual({ success: true, report: updated })
  })

  it.each([undefined, null, 'x', { 0: '/a.webp' }, [1, null]])('treats an unreadable list as nothing seen (%j)', async (seenPhotos) => {
    await patch({ reportId: 'r-1', newStatus: 'approved', seenPhotos })
    expect(mocks.update).toHaveBeenCalledWith('r-1', 'approved', [])
  })

  it('answers 409 with the current report when a photo was not seen', async () => {
    const report = { id: 'r-1', status: 'pending', processed_image_urls: ['/new.webp'] }
    mocks.update.mockRejectedValue(new UnseenReportPhotosError(report as never))
    const response = await patch({ reportId: 'r-1', newStatus: 'approved', seenPhotos: [] })
    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toEqual({ error: expect.stringMatching(/写真が変わりました。.*もう一度選んでください/), report })
  })

  it('changes nothing for people who are not administrators', async () => {
    mocks.verify.mockResolvedValue({ authorized: false, status: 403, error: '管理者権限が必要です' })
    expect((await patch({ reportId: 'r-1', newStatus: 'approved', seenPhotos: [] })).status).toBe(403)
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
