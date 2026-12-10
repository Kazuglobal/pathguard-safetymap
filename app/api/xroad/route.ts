import { NextResponse } from 'next/server'
import { z } from 'zod'
import { buildXRoadRoadQuery, buildXRoadTrafficQuery, latestXRoadRoadTimestamp } from '@/lib/api/xroad-query'
import { fetchXRoadUpstream } from '@/lib/api/xroad-upstream'
import { logServerError } from '@/lib/server-error-log'
import { createServerClient } from '@/lib/supabase-server'
import { checkApiRateLimit, rateLimitedResponse } from '@/lib/upstash-rate-limiter'

const coordSchema = z.object({
  latitude: z.number().min(20).max(47),
  longitude: z.number().min(122).max(154),
  radius: z.number().int().min(100).max(50000),
})

const requestKeys = ['method', 'latitude', 'longitude', 'radius', 'from', 'to']
// Existing traffic-data endpoint uses these observation points.
const schoolAreaObservationCodes = '1010013,1010025,1010037'

export async function GET(request: Request) {
  try {
    const supabase = await createServerClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 })
    }

    // Both public xROAD routes draw from the same per-user upstream budget.
    const limit = await checkApiRateLimit(`xroad-proxy:${user.id}`)
    if (!limit.success) return rateLimitedResponse(limit.reset)

    const { searchParams } = new URL(request.url)
    if (requestKeys.some(key => searchParams.getAll(key).length > 1)) {
      return NextResponse.json({ error: 'xROAD の検索条件が無効です' }, { status: 400 })
    }

    const method = searchParams.get('method')
    if (method !== 'getRoadData' && method !== 'getTrafficData') {
      return NextResponse.json({ error: '無効なメソッドです' }, { status: 400 })
    }

    const parsed = coordSchema.safeParse({
      latitude: Number(searchParams.get('latitude')),
      longitude: Number(searchParams.get('longitude')),
      radius: Number(searchParams.get('radius') ?? (method === 'getRoadData' ? 1000 : 2000)),
    })
    if (!parsed.success) {
      return NextResponse.json({ error: '座標または半径のパラメータが無効です' }, { status: 400 })
    }

    if (method === 'getTrafficData') {
      const query = buildXRoadTrafficQuery(
        'MSTRKCODE', schoolAreaObservationCodes, searchParams.get('from') ?? '', searchParams.get('to') ?? '', false,
      )
      const data = await fetchXRoadUpstream(query)
      if (!data) {
        return NextResponse.json(
          { error: '開始時間と終了時間を YYYYMMDDHHMM 形式で正しい順序で指定してください' },
          { status: 400 },
        )
      }
      return NextResponse.json(data)
    }

    const { latitude, longitude, radius } = parsed.data
    const data = await fetchXRoadUpstream(buildXRoadRoadQuery(latitude, longitude, radius, latestXRoadRoadTimestamp(), '3'))
    if (!data) {
      return NextResponse.json({ error: 'xROAD の検索条件が無効です' }, { status: 400 })
    }
    return NextResponse.json(data)
  } catch (error) {
    logServerError('xroad.GET', error)
    return NextResponse.json({ error: 'xROAD APIでエラーが発生しました' }, { status: 502 })
  }
}

export async function POST() {
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 })
}
