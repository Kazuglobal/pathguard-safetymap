import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(),
  listReports: vi.fn(),
  getReport: vi.fn(),
  recordAttempt: vi.fn(),
  analyze: vi.fn(),
  rateLimit: vi.fn(),
}))

vi.mock('@/lib/auth/actor', () => ({ getActor: mocks.getActor }))
vi.mock('@/lib/auth/service-actor', () => ({
  getServiceActor: () => ({ kind: 'service', name: 'safety-quest' }),
}))
vi.mock('@/lib/db/repos/danger-reports.repo', () => ({
  listDangerReports: mocks.listReports,
  getDangerReportById: mocks.getReport,
}))
vi.mock('@/lib/db/repos/gamification.repo', () => ({
  recordSafetyQuestAttemptAndAward: mocks.recordAttempt,
}))
vi.mock('@/lib/gemini-hazard', () => ({ analyzeImagePipeline: mocks.analyze }))
vi.mock('@/lib/upstash-rate-limiter', () => ({
  checkApiRateLimit: mocks.rateLimit,
  checkHazardAnalysisUploadRateLimit: mocks.rateLimit,
  checkPaidApiRateLimit: mocks.rateLimit,
  rateLimitedResponse: () => new Response(null, { status: 429 }),
}))

const actor = { kind: 'user' as const, id: 'user-1', email: 'test@example.com', isAdmin: false }

function makeJsonRequest(url: string, body: unknown) {
  return new NextRequest(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function reportRow() {
  return {
    id: 'report-1',
    userId: 'owner-1',
    title: '交差点',
    description: '見通しの悪い交差点',
    latitude: 33.59,
    longitude: 130.4,
    dangerType: 'intersection',
    dangerLevel: 4,
    status: 'approved',
    imageKey: 'danger-reports/owner-1/report-1/original.webp',
    processedImageKey: null,
    processedImageKeys: [],
    prefecture: '福岡県',
    prefectureCode: null,
    city: '福岡市',
    municipalityCode: null,
    town: '中央区',
    postalCode: null,
    geocodeSource: null,
    geocodedAt: null,
    geocodeConfidence: null,
    addressHash: null,
    alertRadiusM: null,
    aiModerationStatus: null,
    aiModerationReason: null,
    aiModerationCheckedAt: null,
    aiModerationScore: null,
    createdAt: '2026-05-07T00:00:00.000Z',
    updatedAt: '2026-05-07T00:00:00.000Z',
  }
}

describe('safety quest D1 API routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getActor.mockResolvedValue(actor)
    mocks.listReports.mockResolvedValue([])
    mocks.getReport.mockResolvedValue(null)
    mocks.rateLimit.mockResolvedValue({ success: true })
    mocks.recordAttempt.mockImplementation(async (_actor, _service, input) => ({
      pointsAwarded: input.pointsAwarded,
    }))
  })

  it('requires auth for challenges', async () => {
    mocks.getActor.mockResolvedValue({ kind: 'anon' })
    const { GET } = await import('@/app/api/safety-quest/challenges/route')
    const response = await GET(new NextRequest('http://localhost/api/safety-quest/challenges'))
    expect(response.status).toBe(401)
  })

  it('問題は見本の写真だけを使い、投稿された報告の写真は使い回さない(UIUX改装 項目57)', async () => {
    mocks.listReports.mockResolvedValue([reportRow()])
    const { GET } = await import('@/app/api/safety-quest/challenges/route')
    const response = await GET(new NextRequest('http://localhost/api/safety-quest/challenges'))
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(mocks.listReports).not.toHaveBeenCalled()
    expect(body.challenges.length).toBeGreaterThan(0)
    expect(body.challenges.every((challenge: { sourceType?: string; id: string }) => challenge.sourceType !== 'report' && !challenge.id.startsWith('report-'))).toBe(true)
    expect(JSON.stringify(body)).not.toContain('danger-reports/')
  })

  it('報告から作った問題の id では採点しない', async () => {
    mocks.getReport.mockResolvedValue(reportRow())
    const { POST } = await import('@/app/api/safety-quest/attempts/route')
    const response = await POST(makeJsonRequest('http://localhost/api/safety-quest/attempts', {
      challengeId: 'report-report-1',
      mode: 'hazard',
      userMarkers: [{ id: 'm1', x: 0.2, y: 0.2, width: 0.1, height: 0.1, label: 'hazard', category: 'hazard', timestamp: 1 }],
    }))

    expect(response.status).toBe(404)
    expect(mocks.getReport).not.toHaveBeenCalled()
    expect(mocks.recordAttempt).not.toHaveBeenCalled()
  })

  it('validates marker payloads', async () => {
    const { POST } = await import('@/app/api/safety-quest/attempts/route')
    const response = await POST(makeJsonRequest('http://localhost/api/safety-quest/attempts', {
      challengeId: 'sample-crossing-1',
      mode: 'hazard',
      userMarkers: [{ x: 'bad' }],
    }))
    expect(response.status).toBe(400)
    expect(mocks.recordAttempt).not.toHaveBeenCalled()
  })

  it('keeps private practice separate from public sample attempts', async () => {
    const { POST } = await import('@/app/api/safety-quest/attempts/route')
    const response = await POST(makeJsonRequest('http://localhost/api/safety-quest/attempts', {
      challengeId: 'sample-crossing-1',
      mode: 'private-practice',
      userMarkers: [],
    }))
    expect(response.status).toBe(400)
    expect(mocks.recordAttempt).not.toHaveBeenCalled()
  })

  it('only awards the completed quiz through the atomic D1 operation', async () => {
    const { POST } = await import('@/app/api/safety-quest/attempts/route')
    const attempt = {
      challengeId: 'sample-crossing-1',
      durationMs: 30_000,
      userMarkers: [
        { id: 'm1', x: 0.23, y: 0.27, width: 0.16, height: 0.16, label: 'hazard', category: 'hazard', timestamp: 1 },
        { id: 'm2', x: 0.64, y: 0.36, width: 0.16, height: 0.16, label: 'hazard', category: 'hazard', timestamp: 2 },
        { id: 'm3', x: 0.48, y: 0.56, width: 0.16, height: 0.16, label: 'hazard', category: 'hazard', timestamp: 3 },
      ],
    }
    const url = 'http://localhost/api/safety-quest/attempts'
    const practice = await POST(makeJsonRequest(url, { ...attempt, mode: 'hazard' }))
    expect(practice.status).toBe(200)
    expect((await practice.json()).result).toMatchObject({ pointsAwarded: 0, rewardKeys: [] })

    const response = await POST(makeJsonRequest(url, {
      ...attempt, mode: 'quiz-battle', answerPayload: { answer: 'danger' },
    }))
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.result.matches).toBeGreaterThan(0)
    expect(body.result.pointsAwarded).toBeGreaterThan(0)
    expect(mocks.recordAttempt).toHaveBeenCalledWith(
      actor,
      expect.objectContaining({ kind: 'service' }),
      expect.objectContaining({ challengeId: 'sample-crossing-1', mode: 'quiz-battle', pointsAwarded: body.result.pointsAwarded }),
    )
  })

  it.each([
    { mode: 'hazard', answer: 'danger', points: 0, storedAnswer: null },
    { mode: 'quiz-battle', answer: 'watch', points: 0, storedAnswer: { answer: 'watch', correct: false } },
    { mode: 'quiz-battle', answer: undefined, points: 0, storedAnswer: null },
    { mode: 'quiz-battle', answer: 'danger', points: 0, storedAnswer: { answer: 'danger', correct: true } },
  ])('uses the selected answer and mode to determine quiz points ($mode, $answer)', async ({
    mode, answer, points, storedAnswer,
  }) => {
    const { POST } = await import('@/app/api/safety-quest/attempts/route')
    const response = await POST(makeJsonRequest('http://localhost/api/safety-quest/attempts', {
      challengeId: 'sample-crossing-1',
      mode,
      userMarkers: [],
      answerPayload: { answer, correct: points === 0 },
    }))

    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.result.pointsAwarded).toBe(points)
    expect(body.next.dailyMissionDelta.quizCorrect).toBe(storedAnswer?.correct ? 1 : 0)
    expect(mocks.recordAttempt).toHaveBeenCalledWith(actor, expect.objectContaining({ kind: 'service' }), expect.objectContaining({
      answerPayload: storedAnswer, pointsAwarded: points,
    }))
  })

  it('clears points and reward keys when D1 identifies a replay', async () => {
    mocks.recordAttempt.mockResolvedValue({ pointsAwarded: 0 })
    const { POST } = await import('@/app/api/safety-quest/attempts/route')
    const response = await POST(makeJsonRequest('http://localhost/api/safety-quest/attempts', {
      challengeId: 'sample-crossing-1',
      mode: 'quiz-battle',
      answerPayload: { answer: 'danger' },
      userMarkers: [
        { id: 'm1', x: 0.23, y: 0.27, width: 0.16, height: 0.16, label: 'hazard', category: 'hazard', timestamp: 1 },
        { id: 'm2', x: 0.64, y: 0.36, width: 0.16, height: 0.16, label: 'hazard', category: 'hazard', timestamp: 2 },
        { id: 'm3', x: 0.48, y: 0.56, width: 0.16, height: 0.16, label: 'hazard', category: 'hazard', timestamp: 3 },
      ],
    }))
    const body = await response.json()
    expect(response.status).toBe(200)
    expect(body.result.pointsAwarded).toBe(0)
    expect(body.result.rewardKeys).toEqual([])
    expect(body.next.rewardsUnlocked).toEqual([])
  })

  it('fails closed when attempt persistence fails', async () => {
    mocks.recordAttempt.mockRejectedValue(new Error('D1 unavailable'))
    const { POST } = await import('@/app/api/safety-quest/attempts/route')
    const response = await POST(makeJsonRequest('http://localhost/api/safety-quest/attempts', {
      challengeId: 'sample-crossing-1', mode: 'hazard', userMarkers: [],
    }))
    expect(response.status).toBe(500)
  })

  it('analyzes private practice without publishing it', async () => {
    mocks.analyze.mockResolvedValue({
      vision: { safetyEquipment: [], hazards: [], traffic: [], obstructions: [], inferenceTimeMs: 100 },
      think: { contextualRisks: [], priorityImprovements: [], latentRisks: [], childPerspectiveRisks: [] },
      score: {
        score: 95,
        level: 'safe',
        breakdown: [],
        detectionSummary: { safetyEquipmentCount: 0, hazardCount: 0, trafficCount: 0, obstructionCount: 0 },
        thinkSummary: { contextualRiskCount: 0, highSeverityCount: 0, mediumSeverityCount: 0, lowSeverityCount: 0 },
      },
      educationalTips: ['顔や住所が写る写真は使わないようにしましょう'],
      analysisTimestamp: '2026-05-07T00:00:00.000Z',
    })
    const { POST } = await import('@/app/api/safety-quest/private-practice/route')
    const response = await POST(makeJsonRequest('http://localhost/api/safety-quest/private-practice', {
      imageBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2eQAAAAASUVORK5CYII=', userMarkers: [],
    }))
    const body = await response.json()
    expect(response.status).toBe(200)
    expect(body.private).toBe(true)
    expect(body.pointsAwarded).toBeLessThanOrEqual(120)
    expect(JSON.stringify(body)).not.toContain('published')
  })
})
