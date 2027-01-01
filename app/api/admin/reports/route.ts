import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminRequest } from '@/lib/admin-auth'
import { getReportsWithProfiles, UnseenReportPhotosError, updateReportStatus } from '@/lib/admin-reports-service'

export async function GET() {
  try {
    const { authorized, status, error } = await verifyAdminRequest()
    if (!authorized) {
      return NextResponse.json(
        { error: error ?? '管理者権限が必要です' },
        { status: status ?? 403 }
      )
    }

    const reports = await getReportsWithProfiles()

    return NextResponse.json({ reports })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'レポートの取得に失敗しました'
    return NextResponse.json(
      { error: message },
      { status: 500 }
    )
  }
}

const ALLOWED_STATUSES = ['pending', 'approved', 'published', 'resolved', 'rejected'] as const
type AllowedStatus = typeof ALLOWED_STATUSES[number]

export async function PATCH(request: NextRequest) {
  try {
    const { authorized, status, error } = await verifyAdminRequest()
    if (!authorized) {
      return NextResponse.json(
        { error: error ?? '管理者権限が必要です' },
        { status: status ?? 403 }
      )
    }

    const body = await request.json()
    const { reportId, newStatus, seenPhotos } = body as { reportId?: string; newStatus?: string; seenPhotos?: unknown }

    if (!reportId || typeof reportId !== 'string') {
      return NextResponse.json({ error: 'reportId が必要です' }, { status: 400 })
    }
    if (!newStatus || !ALLOWED_STATUSES.includes(newStatus as AllowedStatus)) {
      return NextResponse.json({ error: '無効なステータスです' }, { status: 400 })
    }

    const seen = Array.isArray(seenPhotos) ? seenPhotos.filter((url): url is string => typeof url === 'string') : []
    const report = await updateReportStatus(reportId, newStatus as AllowedStatus, seen)

    return NextResponse.json({ success: true, report })
  } catch (err) {
    if (err instanceof UnseenReportPhotosError) {
      return NextResponse.json(
        { error: '一覧を開いたあとに、写真が変わりました。写真を確かめてから、もう一度選んでください。', report: err.report },
        { status: 409 },
      )
    }
    const message = err instanceof Error ? err.message : 'ステータス更新に失敗しました'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
