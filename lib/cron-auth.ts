import { createHash, timingSafeEqual } from 'node:crypto'
import { type NextRequest, NextResponse } from 'next/server'

import { getMaintenanceMode } from '@/lib/maintenance'

/**
 * CRON_SECRET bearer token 認証チェック。
 * メンテナンス中は 503、シークレットが未設定または不一致なら 401 を返す。
 */
export function verifyCronSecret(req: NextRequest): NextResponse | null {
  if (getMaintenanceMode() === 'read_only') {
    return NextResponse.json(
      { error: 'メンテナンス中のため書き込みを停止しています' },
      { status: 503, headers: { 'Retry-After': '300' } },
    )
  }

  const cronSecret = process.env.CRON_SECRET?.trim()
  const authHeader = req.headers.get('authorization')
  const bearerPrefix = 'Bearer '
  const token = authHeader?.startsWith(bearerPrefix) ? authHeader.slice(bearerPrefix.length).trim() : undefined
  if (cronSecret && token) {
    const provided = createHash('sha256').update(token).digest()
    const expected = createHash('sha256').update(cronSecret).digest()
    if (timingSafeEqual(provided, expected)) return null
  }

  return NextResponse.json({ error: '認証が必要です' }, { status: 401 })
}
