import { NextResponse } from 'next/server'

import { cachedOverview, overviewGrid } from '@/lib/db/repos/report-overview'
import { getActor } from '@/lib/auth/actor'
import { toDangerReportJson, toDangerReportJsonForViewer } from '@/lib/danger-report-api'
import { AuthzError } from '@/lib/db/authz'
import {
  createDangerReport,
  listDangerReports,
  validateCreate,
  type CreateDangerReportInput,
  type DangerReportListInput,
} from '@/lib/db/repos/danger-reports.repo'
import { ReportCreateRateLimitError, ReportCreateUnavailableError } from '@/lib/db/report-create-errors'
import { createRouteReportNotification } from '@/lib/db/repos/notifications.repo'
import { withGsiAddressFallback } from '@/lib/geocoding/gsi-reverse-geocode'
import { checkApiRateLimit, rateLimitedResponse } from '@/lib/upstash-rate-limiter'

export const runtime = 'nodejs'

type JsonObject = Record<string, unknown>

function nullableString(value: unknown): string | null | undefined {
  return value == null ? undefined : typeof value === 'string' ? value : null
}

function geocodeSource(value: unknown): CreateDangerReportInput['geocodeSource'] {
  if (value == null) return undefined
  if (value === 'mapbox' || value === 'gsi' || value === 'osm' || value === 'manual' || value === 'batch') {
    return value
  }
  throw new RangeError('Invalid geocode source')
}

function parseInput(body: JsonObject): CreateDangerReportInput {
  const input: CreateDangerReportInput = {
    title: typeof body.title === 'string' ? body.title : '',
    description: nullableString(body.description),
    dangerType: typeof body.danger_type === 'string' ? body.danger_type : '',
    dangerLevel: Number(body.danger_level),
    latitude: Number(body.latitude),
    longitude: Number(body.longitude),
    prefecture: nullableString(body.prefecture),
    city: nullableString(body.city),
    municipalityCode: nullableString(body.municipality_code),
    town: nullableString(body.town),
    postalCode: nullableString(body.postal_code),
    geocodeSource: geocodeSource(body.geocode_source),
    geocodeConfidence: body.geocode_confidence == null ? undefined : Number(body.geocode_confidence),
    geocodedAt: nullableString(body.geocoded_at),
    addressHash: nullableString(body.address_hash),
    alertRadiusM: body.alert_radius_m == null ? undefined : Number(body.alert_radius_m),
  }
  if (body.prefecture_code != null) input.prefectureCode = Number(body.prefecture_code)
  return input
}

function finiteParam(params: URLSearchParams, name: string): number | undefined {
  const raw = params.get(name)
  if (raw == null || raw === '') return undefined
  const value = Number(raw)
  if (!Number.isFinite(value)) throw new RangeError(`Invalid ${name}`)
  return value
}

function parseListInput(params: URLSearchParams): DangerReportListInput {
  const statuses = params.getAll('status').flatMap((value) => value.split(',')).filter(Boolean)
  const minLng = finiteParam(params, 'minLng')
  const minLat = finiteParam(params, 'minLat')
  const maxLng = finiteParam(params, 'maxLng')
  const maxLat = finiteParam(params, 'maxLat')
  const boundsValues = [minLng, minLat, maxLng, maxLat]
  if (boundsValues.some((value) => value !== undefined) && boundsValues.some((value) => value === undefined)) {
    throw new RangeError('Incomplete bounds')
  }
  return {
    ...(statuses.length ? { statuses } : {}),
    ...(params.get('owner') === 'me' ? { ownerId: '__ACTOR__' } : {}),
    ...(params.get('prefecture') ? { prefecture: params.get('prefecture')! } : {}),
    ...(params.get('city') ? { city: params.get('city')! } : {}),
    ...(params.get('dangerType') && params.get('dangerType') !== 'all'
      ? { dangerType: params.get('dangerType')! }
      : {}),
    ...(finiteParam(params, 'minimumDangerLevel') != null
      ? { minimumDangerLevel: finiteParam(params, 'minimumDangerLevel') }
      : {}),
    ...(finiteParam(params, 'dangerLevel') != null ? { exactDangerLevel: finiteParam(params, 'dangerLevel') } : {}),
    ...(params.get('createdAfter') ? { createdAfter: params.get('createdAfter')! } : {}),
    ...(minLng != null && minLat != null && maxLng != null && maxLat != null
      ? { bounds: { minLng, minLat, maxLng, maxLat } }
      : {}),
    ...(finiteParam(params, 'limit') != null ? { limit: finiteParam(params, 'limit') } : {}),
  }
}

export async function GET(request: Request) {
  try {
    const actor = await getActor()
    const input = parseListInput(new URL(request.url).searchParams)
    if (input.ownerId === '__ACTOR__') {
      if (actor.kind !== 'user') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      input.ownerId = actor.id
    }
    const url = new URL(request.url)
    if (url.searchParams.get('overview') === '1' && actor.kind === 'user' && !actor.isAdmin) {
      const grid = overviewGrid(input)
      if (grid) {
        const [cells, pending] = await Promise.all([
          cachedOverview(grid, url.origin),
          listDangerReports(actor, { ...input, statuses: ['pending'], ownerId: actor.id }),
        ])
        return NextResponse.json({
          cells, reports: pending.map(report => toDangerReportJsonForViewer(report, actor)),
        }, { headers: { 'Cache-Control': 'private, no-store' } })
      }
    }
    const reports = await listDangerReports(actor, input)
    // ほかの人の報告は投稿者の id・審査の理由・細かい日時と座標・ぼかしていない写真を返さない
    return NextResponse.json({ reports: reports.map((report) => toDangerReportJsonForViewer(report, actor)) })
  } catch (error) {
    if (error instanceof AuthzError) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    if (error instanceof RangeError) return NextResponse.json({ error: error.message }, { status: 400 })
    console.error('[api/reports] list failed', error instanceof Error ? error.message : 'unknown')
    return NextResponse.json({ error: 'Failed to list danger reports' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const actor = await getActor()
  if (actor.kind === 'anon') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (actor.kind !== 'user') return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const rate = await checkApiRateLimit(`report-create:${actor.id}`)
    if (rate.unavailable) {
      // Upstash に問い合わせられなかった(超えたのではない)。必須の割り当ては D1 がかけるので先へ進む。
      console.error('[api/reports] Redis rate limit unavailable; enforcing D1 quotas')
    } else if (!rate.success) {
      return rateLimitedResponse(Math.max(rate.reset ?? 0, Date.now() + 1000))
    }
  } catch {
    // D1 enforces the mandatory quotas even if the optional Redis guard fails.
    console.error('[api/reports] Redis rate limit unavailable; enforcing D1 quotas')
  }

  try {
    const body = await request.json() as unknown
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }
    const bodyObject = body as JsonObject
    const parsed = parseInput(bodyObject)
    // 不正な投稿で外部の住所検索を呼ばないよう、先に入力を確かめる
    validateCreate(parsed)
    const input = await withGsiAddressFallback(parsed)
    if (!input.prefecture?.trim()) {
      console.warn('[api/reports] address lookup failed; saving without prefecture')
    }
    const report = await createDangerReport(actor, input)
    const routeName = typeof bodyObject.route_context_name === 'string'
      ? bodyObject.route_context_name.trim()
      : ''
    if (routeName) {
      try {
        await createRouteReportNotification(actor, {
          reportId: report.id,
          reportTitle: report.title,
          routeId: typeof bodyObject.route_context_id === 'string' ? bodyObject.route_context_id : null,
          routeName,
        })
      } catch (error) {
        console.error('[api/reports] route notification failed', error instanceof Error ? error.message : 'unknown')
      }
    }
    return NextResponse.json({ report: toDangerReportJson(report), pointsAwarded: 0 }, { status: 201 })
  } catch (error) {
    if (error instanceof ReportCreateRateLimitError) {
      return rateLimitedResponse(Math.max(error.reset, Date.now() + 1000))
    }
    if (error instanceof ReportCreateUnavailableError) {
      console.error('[api/reports] D1 report creation unavailable')
      return NextResponse.json({ error: '報告を保存できません。しばらく後にお試しください。' }, { status: 503 })
    }
    if (error instanceof AuthzError) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    if (error instanceof RangeError || error instanceof SyntaxError) {
      return NextResponse.json({ error: 'Invalid danger report' }, { status: 400 })
    }
    console.error('[api/reports] create failed', error instanceof Error ? error.message : 'unknown')
    return NextResponse.json({ error: 'Failed to create danger report' }, { status: 500 })
  }
}
