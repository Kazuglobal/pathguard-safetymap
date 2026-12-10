import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const mocks = vi.hoisted(() => ({ user: vi.fn(), actor: vi.fn(), uploadRate: vi.fn(), rate: vi.fn(), analyze: vi.fn(), points: vi.fn() }))
vi.mock('@/lib/supabase-server', () => ({ createServerClient: async () => ({ auth: { getUser: mocks.user } }) }))
vi.mock('@/lib/auth/actor', () => ({ getActor: mocks.actor }))
vi.mock('@/lib/gemini-hazard', () => ({ analyzeImagePipeline: mocks.analyze }))
vi.mock('@/lib/api-usage-logger', () => ({ logApiUsage: vi.fn() }))
vi.mock('@/lib/db/repos/gamification.repo', () => ({ incrementPoints: mocks.points }))
vi.mock('@/lib/upstash-rate-limiter', async original => ({
  ...await original<typeof import('@/lib/upstash-rate-limiter')>(),
  checkHazardAnalysisUploadRateLimit: mocks.uploadRate,
  checkPaidApiRateLimit: mocks.rate,
}))
import { logApiUsage } from '@/lib/api-usage-logger'
import { POST as hazard } from '@/app/api/hazard-game/analyze/route'
import { POST as practice } from '@/app/api/safety-quest/private-practice/route'
import { MAX_HAZARD_ANALYSIS_BODY_BYTES } from '@/lib/hazard-game-request'
const request = (body: unknown) => new NextRequest('http://localhost/api/analyze', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
})
const imageBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2eQAAAAASUVORK5CYII='
const rawWebp = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA'
const analysis = {
  vision: { hazards: [], safetyEquipment: [], traffic: [], obstructions: [], inferenceTimeMs: 1 },
  think: { contextualRisks: [] }, score: { score: 100, level: 'safe' },
  educationalTips: [], analysisTimestamp: '2026-09-04T00:00:00Z',
}
describe('paid AI analysis boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.user.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null })
    mocks.actor.mockResolvedValue({ kind: 'user', id: 'user-1' })
    mocks.uploadRate.mockResolvedValue({ success: true })
    mocks.rate.mockResolvedValue({ success: true })
    mocks.analyze.mockResolvedValue(analysis)
  })
  it.each([hazard, practice])('accepts the raw WebP base64 produced by the browser upload flow', async handler => {
    const response = await handler(request({ imageBase64: rawWebp, userMarkers: [], promptType: 'child' }))
    expect(response.status).toBe(200)
    expect(mocks.analyze.mock.calls[0][0]).toBe(`data:image/webp;base64,${rawWebp}`)
  })

  it.each([hazard, practice])('restores optional base64 padding before analysis', async handler => {
    const response = await handler(request({ imageBase64: imageBase64.slice(0, -1) }))
    expect(response.status).toBe(200)
    expect(mocks.analyze.mock.calls[0][0]).toBe(imageBase64)
  })

  it('logs a safe cause when image analysis times out', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      mocks.analyze.mockRejectedValue(new Error('request timeout; request detail suppressed'))
      const response = await hazard(request({ imageBase64, userMarkers: [], promptType: 'child' }))
      expect(response.status).toBe(422)
      expect(await response.json()).toEqual({ error: '画像の分析中にエラーが発生しました。' })
      expect(log).toHaveBeenCalledWith('hazard-game/analyze.pipeline', {
        name: 'TimeoutError',
        message: 'Upstream operation timed out or was aborted',
      })
    } finally {
      log.mockRestore()
    }
  })
  it.each([hazard, practice])('blocks AI on quota rejection', async handler => {
    mocks.rate.mockResolvedValue({ success: false, reset: Date.now() + 60_000 })
    expect((await handler(request({ imageBase64, userMarkers: [] }))).status).toBe(429)
    expect(mocks.rate).toHaveBeenCalledWith('ai', 'user-1')
    expect(mocks.analyze).not.toHaveBeenCalled()
    expect(mocks.points).not.toHaveBeenCalled()
  })

  it.each([hazard, practice])('rejects upload-rate-limited requests before consuming the body or provider quota', async handler => {
    mocks.uploadRate.mockResolvedValue({ success: false, reset: Date.now() + 60_000 })
    const incoming = request({ imageBase64, userMarkers: [] })
    const response = await handler(incoming)
    expect(response.status).toBe(429)
    expect(incoming.bodyUsed).toBe(false)
    expect(mocks.uploadRate).toHaveBeenCalledWith('user-1')
    expect(mocks.rate).not.toHaveBeenCalled()
    expect(mocks.analyze).not.toHaveBeenCalled()
  })
  it.each([hazard, practice])('validates before quota reservation', async handler => {
    for (const body of [
      null, [], {}, { imageBase64: 7 },
      { imageBase64: imageBase64.replace('image/png', 'video/mp4') },
      { imageBase64: imageBase64.replace('image/png', 'image/jpeg') },
    ]) {
      expect((await handler(request(body))).status).toBe(400)
    }
    expect(mocks.uploadRate).toHaveBeenCalledTimes(6)
    expect(mocks.rate).not.toHaveBeenCalled()
  })
  it.each([hazard, practice])('validates marker categories, labels and geometry before calling AI', async handler => {
    const marker = { x: 0.1, y: 0.2, width: 0.3, height: 0.4, category: 'traffic', label: '交通 1' }
    for (const invalid of [
      { ...marker, category: 'other' },
      { ...marker, label: 'first\nsecond' },
      { ...marker, x: 0.9 },
    ]) {
      expect((await handler(request({ imageBase64, userMarkers: [invalid] }))).status).toBe(400)
    }
    expect(mocks.rate).not.toHaveBeenCalled()
    expect(mocks.analyze).not.toHaveBeenCalled()

    expect((await handler(request({ imageBase64, userMarkers: [marker] }))).status).toBe(200)
    expect(mocks.analyze).toHaveBeenCalledTimes(1)
  })
  it('blocks unsupported prompt types before calling AI', async () => {
    expect((await hazard(request({ imageBase64, promptType: 'other' }))).status).toBe(400)
    expect(mocks.analyze).not.toHaveBeenCalled()
  })
  it.each([hazard, practice])('authenticates before quota reservation', async handler => {
    mocks.user.mockResolvedValue({ data: { user: null }, error: null })
    mocks.actor.mockResolvedValue({ kind: 'anon' })
    expect((await handler(request({ imageBase64 }))).status).toBe(401)
    expect(mocks.uploadRate).not.toHaveBeenCalled()
    expect(mocks.rate).not.toHaveBeenCalled()
  })
  it('preserves hazard analysis but never mints points, even on replay', async () => {
    for (let i = 0; i < 2; i++) {
      const response = await hazard(request({ imageBase64 }))
      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({ score: analysis.score, legacyScore: 100, overallSafety: 5 })
    }
    expect(mocks.points).not.toHaveBeenCalled()
  })
  it('logs Claude with its real token counts, and Gemini only when Gemini answered', async () => {
    mocks.analyze.mockImplementation(async (_image: string, options: { onClaudeUsage?: (a: unknown) => void }) => {
      options.onClaudeUsage?.({ model: 'claude-haiku-5-5', inputTokens: 3000, outputTokens: 2000, ok: true })
      return { ...analysis, analysisModel: { provider: 'anthropic', model: 'claude-haiku-5-5' } }
    })
    expect((await hazard(request({ imageBase64 }))).status).toBe(200)
    expect(vi.mocked(logApiUsage)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(logApiUsage).mock.calls[0][0]).toMatchObject({
      api_provider: 'anthropic', model_name: 'claude-haiku-5-5', input_tokens: 3000, output_tokens: 2000, success: true,
    })
    // $0.10 / $0.50 per 1M tokens
    expect(vi.mocked(logApiUsage).mock.calls[0][0].estimated_cost_usd).toBeCloseTo(0.0003 + 0.001, 10)

    vi.mocked(logApiUsage).mockClear()
    mocks.analyze.mockImplementation(async (_image: string, options: { onClaudeUsage?: (a: unknown) => void }) => {
      options.onClaudeUsage?.({ model: 'claude-haiku-5-5', inputTokens: 3000, outputTokens: 20, ok: false })
      return analysis
    })
    expect((await hazard(request({ imageBase64 }))).status).toBe(200)
    expect(vi.mocked(logApiUsage).mock.calls.map(([entry]) => [entry.api_provider, entry.success])).toEqual([
      ['anthropic', false],
      ['gemini', true],
    ])
  })
  it('does not name an AI company in the quota message shown to users', async () => {
    mocks.analyze.mockRejectedValue(new Error('quota exceeded'))
    const response = await hazard(request({ imageBase64 }))
    expect(response.status).toBe(429)
    expect((await response.json()).error).not.toMatch(/Gemini|Google|Claude|Anthropic|OpenAI/)
  })
  it.each([hazard, practice])('stops reading an oversized body stream without relying on content-length', async handler => {
    const chunk = new Uint8Array(MAX_HAZARD_ANALYSIS_BODY_BYTES / 4).fill(0x20)
    const cancel = vi.fn()
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(chunk)
      },
      cancel,
    })
    const streamed = new NextRequest('http://localhost/api/analyze', { method: 'POST', body })
    const response = await handler(streamed)
    expect(response.status).toBe(413)
    expect(cancel).toHaveBeenCalledOnce()
    expect(mocks.rate).not.toHaveBeenCalled()
    expect(mocks.analyze).not.toHaveBeenCalled()
  })

  it.each([hazard, practice])('returns 413 before reading a body declared larger than the upload limit', async handler => {
    const incoming = new NextRequest('http://localhost/api/analyze', {
      method: 'POST',
      body: '{}',
      headers: { 'content-length': String(MAX_HAZARD_ANALYSIS_BODY_BYTES + 1) },
    })
    expect((await handler(incoming)).status).toBe(413)
    expect(incoming.bodyUsed).toBe(false)
    expect(mocks.rate).not.toHaveBeenCalled()
  })

  it('still rejects overflow when the body source does not settle cancellation promptly', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_HAZARD_ANALYSIS_BODY_BYTES + 1))
      },
      cancel: () => new Promise<void>(() => {}),
    })
    const incoming = new NextRequest('http://localhost/api/analyze', { method: 'POST', body })

    expect((await hazard(incoming)).status).toBe(413)
    expect(incoming.body?.locked).toBe(false)
    expect(mocks.rate).not.toHaveBeenCalled()
  })
})
