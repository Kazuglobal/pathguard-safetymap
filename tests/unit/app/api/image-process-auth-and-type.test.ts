import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(),
  getReport: vi.fn(),
  setImages: vi.fn(),
  imageInfo: vi.fn(),
  imageOutput: vi.fn(),
  r2Put: vi.fn(),
  r2Delete: vi.fn(),
  rate: vi.fn(),
}))

vi.mock('@/lib/auth/actor', () => ({ getActor: mocks.getActor }))
vi.mock('@/lib/upstash-rate-limiter', async (original) => ({
  ...await original<typeof import('@/lib/upstash-rate-limiter')>(),
  checkPaidApiRateLimit: mocks.rate,
}))
vi.mock('@/lib/db/repos/danger-reports.repo', () => ({
  getDangerReportForImageUpdate: mocks.getReport,
  setDangerReportImages: mocks.setImages,
}))
vi.mock('@opennextjs/cloudflare', () => ({
  getCloudflareContext: () => ({
    env: {
      IMAGES: {
        info: mocks.imageInfo,
        input: () => ({ output: mocks.imageOutput }),
      },
      MEDIA_PRIVATE: { put: mocks.r2Put, delete: mocks.r2Delete },
    },
  }),
}))

import { POST } from '@/app/api/image/process/route'
import { AuthzError } from '@/lib/db/authz'

const owner = { kind: 'user' as const, id: 'owner-1', email: null, isAdmin: false }

function report(overrides: Record<string, unknown> = {}) {
  return {
    id: 'report-1',
    userId: 'owner-1',
    imageKey: null,
    processedImageKeys: [],
    ...overrides,
  }
}

function requestWith(fields: Record<string, FormDataEntryValue | null>): Request {
  return {
    headers: new Headers(),
    formData: vi.fn(async () => ({ get: (key: string) => fields[key] ?? null })),
  } as unknown as Request
}

function imageFile(name = 'sample.png', type = 'image/png') {
  const file = new File([new Uint8Array([1, 2, 3])], name, { type })
  Object.defineProperty(file, 'stream', {
    configurable: true,
    value: () => new Response(new Uint8Array([1, 2, 3])).body,
  })
  return file
}

describe('app/api/image/process D1 + R2 upload', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getActor.mockResolvedValue(owner)
    mocks.rate.mockResolvedValue({ success: true })
    mocks.getReport.mockResolvedValue(report())
    mocks.setImages.mockResolvedValue(report())
    mocks.imageInfo.mockResolvedValue({ format: 'image/png' })
    mocks.imageOutput.mockResolvedValue({
      image: () => new Response(new Uint8Array([4, 5, 6])).body,
    })
    mocks.r2Put.mockResolvedValue({})
    mocks.r2Delete.mockResolvedValue(undefined)
  })

  it('requires authentication', async () => {
    mocks.getActor.mockResolvedValue({ kind: 'anon' })
    const response = await POST(requestWith({ file: imageFile(), reportId: 'report-1' }))
    expect(response.status).toBe(401)
    expect(mocks.r2Put).not.toHaveBeenCalled()
  })

  it('prevents cross-user image updates before touching R2', async () => {
    mocks.getReport.mockRejectedValue(new AuthzError('update', 'danger_reports'))
    const response = await POST(requestWith({ file: imageFile(), reportId: 'report-1' }))
    expect(response.status).toBe(403)
    expect(mocks.r2Put).not.toHaveBeenCalled()
  })

  it('rejects mismatched extensions and MIME types', async () => {
    const response = await POST(requestWith({ file: imageFile('sample.txt', 'image/png'), reportId: 'report-1' }))
    expect(response.status).toBe(400)
    expect(mocks.getReport).not.toHaveBeenCalled()
  })

  it('報告の写真は、端末でぼかした WebP(masked=1)でなければ受け付けない(UIUX改装 項目57)', async () => {
    const unmarked = await POST(requestWith({ file: imageFile('photo.webp', 'image/webp'), reportId: 'report-1', imageType: 'original' }))
    const png = await POST(requestWith({ file: imageFile(), reportId: 'report-1', imageType: 'original', masked: '1' }))

    expect(unmarked.status).toBe(400)
    expect(png.status).toBe(400)
    await expect(unmarked.json()).resolves.toMatchObject({ message: '端末でぼかした写真だけを送れます。写真を選び直してください。' })
    expect(mocks.imageInfo).not.toHaveBeenCalled()
    expect(mocks.r2Put).not.toHaveBeenCalled()
    expect(mocks.setImages).not.toHaveBeenCalled()
  })

  it('加工画像は、ぼかした写真から作った印(masked=1)があるときだけ「ぼかし済み」のキーにする', async () => {
    await POST(requestWith({ file: imageFile(), reportId: 'report-1', imageType: 'processed' }))
    await POST(requestWith({ file: imageFile(), reportId: 'report-1', imageType: 'processed', masked: '1' }))

    const keys = mocks.r2Put.mock.calls.map(([key]) => key as string)
    expect(keys[0]).toMatch(/^danger-reports\/owner-1\/report-1\/(?!m-)[\w-]+\.webp$/)
    expect(keys[1]).toMatch(/^danger-reports\/owner-1\/report-1\/m-[\w-]+\.webp$/)
  })

  it('管理者が上げた加工画像も、masked=1 が無ければ「ぼかし済み」のキーにしない(ほかの人には見せない)', async () => {
    mocks.getActor.mockResolvedValue({ ...owner, id: 'admin-1', isAdmin: true })
    await POST(requestWith({ file: imageFile(), reportId: 'report-1', imageType: 'processed' }))
    const keys = mocks.r2Put.mock.calls.map(([key]) => key as string)
    expect(keys.at(-1)).toMatch(/^danger-reports\/owner-1\/report-1\/(?!m-)[\w-]+\.webp$/)
  })

  it('re-encodes originals with Images, stores a private key, and updates D1', async () => {
    const response = await POST(requestWith({
      file: imageFile('photo.webp', 'image/webp'), reportId: 'report-1', imageType: 'original', masked: '1',
    }))
    expect(response.status).toBe(200)
    expect(mocks.imageInfo).toHaveBeenCalledTimes(1)
    expect(mocks.r2Put).toHaveBeenCalledWith(
      expect.stringMatching(/^danger-reports\/owner-1\/report-1\/m-[\w-]+\.webp$/),
      expect.anything(),
      expect.objectContaining({ httpMetadata: expect.objectContaining({ contentType: 'image/webp' }) }),
    )
    expect(mocks.setImages).toHaveBeenCalledWith(
      owner,
      'report-1',
      { imageKey: expect.stringMatching(/^danger-reports\/owner-1\/report-1\//), imageMasked: true },
    )
    await expect(response.json()).resolves.toMatchObject({
      imageUrl: expect.stringMatching(/^\/api\/media\/private\/danger-reports\/owner-1\/report-1\//),
    })
  })

  it('rejects an out-of-range replaceIndex before paid work', async () => {
    mocks.getReport.mockResolvedValue(report({ processedImageKeys: [] }))
    const response = await POST(requestWith({
      file: imageFile(), reportId: 'report-1', imageType: 'processed', replaceIndex: '0',
    }))
    expect(response.status).toBe(400)
    expect(mocks.rate).not.toHaveBeenCalled()
    expect(mocks.r2Put).not.toHaveBeenCalled()
    expect(mocks.setImages).not.toHaveBeenCalled()
  })

  it('rejects bytes that Cloudflare Images cannot decode', async () => {
    mocks.imageInfo.mockRejectedValue(new Error('invalid image'))
    const response = await POST(requestWith({ file: imageFile(), reportId: 'report-1' }))
    expect(response.status).toBe(400)
    expect(mocks.r2Put).not.toHaveBeenCalled()
  })

  it('blocks image processing before any Images or R2 work', async () => {
    mocks.rate.mockResolvedValue({ success: false, reset: Date.now() + 60_000 })
    const response = await POST(requestWith({ file: imageFile(), reportId: 'report-1' }))
    expect(response.status).toBe(429)
    expect(Number(response.headers.get('Retry-After'))).toBeGreaterThan(0)
    expect(mocks.rate).toHaveBeenCalledWith('image-processing', owner.id)
    expect(mocks.imageInfo).not.toHaveBeenCalled()
    expect(mocks.r2Put).not.toHaveBeenCalled()
  })

  it.each([
    [{ success: false, reset: 1, daily: true }, '写真の保存は、きょうの分を使い切りました。'],
    [{ success: false, reset: 1 }, 'いまは写真を保存できません。'],
  ])('says whether the whole day is used up (%o)', async (rate, message) => {
    mocks.rate.mockResolvedValue(rate)
    const response = await POST(requestWith({ file: imageFile(), reportId: 'report-1' }))
    expect(response.status).toBe(429)
    await expect(response.json()).resolves.toEqual({ error: message })
  })
})
