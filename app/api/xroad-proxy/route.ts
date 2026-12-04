import { NextResponse } from 'next/server'
import { fetchXRoadUpstream, XRoadUpstreamError } from '@/lib/api/xroad-upstream'
import { logServerError } from '@/lib/server-error-log'
import { createServerClient } from '@/lib/supabase-server'
import { checkApiRateLimit, rateLimitedResponse } from '@/lib/upstash-rate-limiter'

export async function GET(request: Request) {
  try {
    const supabase = await createServerClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: '認証が必要です' }, { status: 401 })
    }

    const limit = await checkApiRateLimit(`xroad-proxy:${user.id}`)
    if (!limit.success) return rateLimitedResponse(limit.reset)

    const data = await fetchXRoadUpstream(new URL(request.url).searchParams)
    if (!data) {
      return NextResponse.json({ error: 'xROAD の検索条件が無効です' }, { status: 400 })
    }
    return NextResponse.json(data)
  } catch (error) {
    logServerError('xroad-proxy.GET', error)
    return NextResponse.json(
      { error: 'xROAD APIでエラーが発生しました' },
      { status: error instanceof XRoadUpstreamError ? error.status : 502 },
    )
  }
}
