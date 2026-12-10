import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { broadcastPush } from '@/lib/web-push'
import { buildNewsPushPayload, buildMagazinePushPayload } from '@/lib/notifications/builders'
import { verifyCronSecret } from '@/lib/cron-auth'
import { claimContentNotification } from '@/lib/push-notifications/content-cooldown'
import { logServerError } from '@/lib/server-error-log'

const bodySchema = z.object({
  type: z.enum(['news', 'magazine']),
  title: z.string().min(1).max(200),
  excerpt: z.string().max(500).optional(),
  slug: z.string().max(200).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
})

export async function POST(req: NextRequest) {
  const authError = verifyCronSecret(req)
  if (authError) return authError

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'リクエストボディが不正です' }, { status: 400 })
  }

  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'パラメータが不正です', details: parsed.error.flatten() },
      { status: 400 }
    )
  }

  const { type, title, slug } = parsed.data

  const claim = await claimContentNotification(type, slug)
  if (claim === 'unavailable') {
    console.error('[push/notify-content] cooldown storage unavailable')
    return NextResponse.json({ error: '現在通知を送信できません' }, { status: 503 })
  }
  if (claim === 'duplicate') {
    return NextResponse.json(
      { error: '同じコンテンツへの通知は1時間以内に再送できません' },
      { status: 429 }
    )
  }

  const payload =
    type === 'news'
      ? buildNewsPushPayload({ slug, title })
      : buildMagazinePushPayload({ slug, title })

  try {
    const notified = await broadcastPush(payload, type)
    return NextResponse.json({ notified })
  } catch (error) {
    // Some recipients may already have received the push. Keep the claim until it expires.
    logServerError('push/notify-content.broadcast', error)
    return NextResponse.json({ error: '通知送信に失敗しました' }, { status: 500 })
  }
}
