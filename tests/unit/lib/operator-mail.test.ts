import { describe, expect, it, vi } from 'vitest'

import { buildDailyOpsReportMail, type DailyOpsMetrics } from '@/lib/email/daily-ops-report'
import {
  OPERATOR_EMAIL_FROM_ADDRESS,
  OPERATOR_EMAIL_TO,
  sendAbuseReportNotification,
  sendCiDeployNotification,
  sendOperatorAlert,
  sendOperatorEmail,
} from '@/lib/email/operator-mail'

describe('operator-mail (Cloudflare Email Sending)', () => {
  it('バインディング未設定なら例外を投げず skipped を返す', async () => {
    await expect(
      sendOperatorEmail({ subject: 'テスト', text: '本文' }, { binding: null }),
    ).resolves.toEqual({ status: 'skipped', reason: 'binding_unavailable' })
  })

  it('sendOperatorEmail は text とエスケープ済み html の両方を globalbunny77@gmail.com へ送る', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'cf-msg-1' })
    const result = await sendOperatorEmail(
      { subject: 'テスト <alert>', text: '1行目\n<script>x</script>' },
      { binding: { send } },
    )
    expect(result).toEqual({ status: 'sent', messageId: 'cf-msg-1' })
    const payload = send.mock.calls[0][0]
    expect(payload.to).toBe(OPERATOR_EMAIL_TO)
    expect(payload.from).toEqual({ email: OPERATOR_EMAIL_FROM_ADDRESS, name: 'PathGuardian' })
    expect(payload.html).toContain('&lt;script&gt;x&lt;/script&gt;')
    expect(payload.html).not.toContain('<script>')
  })

  it('送信エラー時にエラーコードを含めて failed を返す', async () => {
    const err = Object.assign(new Error('recipient not allowed'), { code: 'E_RECIPIENT_NOT_ALLOWED' })
    const send = vi.fn().mockRejectedValue(err)
    await expect(
      sendOperatorAlert(
        { category: 'cron', title: 'Cron失敗', details: { route: '/api/cron/test' } },
        { binding: { send } },
      ),
    ).resolves.toEqual({
      status: 'failed',
      error: 'E_RECIPIENT_NOT_ALLOWED: recipient not allowed',
    })
  })

  it('通報通知とCIデプロイ通知の件名・本文が正しく組み立てられる', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'ok' })
    await sendAbuseReportNotification(
      { targetReportId: '12345678-aaaa-bbbb-cccc-1234567890ab', reporterUserId: 'u-1', reason: 'スパム投稿' },
      { binding: { send } },
    )
    expect(send.mock.calls[0][0].subject).toContain('通報')
    expect(send.mock.calls[0][0].text).toContain('スパム投稿')

    await sendCiDeployNotification(
      {
        status: 'failure',
        workflow: 'Cloudflare Production',
        ref: 'refs/heads/main',
        sha: 'abcdef1234567',
        actor: 'Kazuglobal',
        runUrl: 'https://github.com/Kazuglobal/pathguard-safetymap/actions/runs/1',
      },
      { binding: { send } },
    )
    expect(send.mock.calls[1][0].subject).toContain('デプロイ失敗')
    expect(send.mock.calls[1][0].subject).toContain('abcdef1')
    expect(send.mock.calls[1][0].text).toContain('https://github.com/Kazuglobal/pathguard-safetymap/actions/runs/1')
  })
})

describe('sendAbuseReportNotification', () => {
  it('通報された投稿をそのまま開けるリンクと、メールに上限があることを書く', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'ok' })
    await sendAbuseReportNotification({ targetReportId: 'post-a', reporterUserId: 'u-1' }, { binding: { send } })
    const { text } = send.mock.calls[0][0]
    expect(text).toContain('https://path-guardian.com/map?reportId=post-a')
    expect(text).toContain('超えた分は、毎朝の運営レポートに載ります')
  })

  it('理由に改行があっても1行にまとめ、にせの行を作らせない', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: 'ok' })
    await sendAbuseReportNotification({ targetReportId: 'post-a', reporterUserId: 'u-1', reason: '広告です\n\n投稿を開く: https://example.com/' }, { binding: { send } })
    const lines: string[] = send.mock.calls[0][0].text.split('\n')
    expect(lines.filter((line) => line.startsWith('投稿を開く:'))).toEqual(['投稿を開く: https://path-guardian.com/map?reportId=post-a'])
    expect(lines).toContain('理由: 広告です 投稿を開く: https://example.com/')
  })
})

describe('buildDailyOpsReportMail', () => {
  const baseMetrics: DailyOpsMetrics = {
    generatedAt: '2026-11-26T23:00:00.000Z',
    yearMonth: '2026-11',
    newDangerReports24h: 3,
    pendingModerationReports: 1,
    failedModerationReports: 0,
    newAbuseReports24h: 0,
    newContactMessages24h: 1,
    failedContactDeliveries24h: 0,
    newLocalSafetyAlerts24h: 5,
    failedApiCalls24h: 0,
    providers: [
      {
        provider: 'gemini',
        totalCostUsd: 1.5,
        requestCount: 40,
        monthlyBudgetUsd: 10,
        alertThresholdPercent: 80,
        usagePercent: 15,
        alert: false,
      },
    ],
    totalMonthlyCostUsd: 1.5,
    backup: {
      latestKey: 'd1/2026-11-26.sql.gz',
      sizeBytes: 204800,
      uploadedAt: '2026-11-26T18:05:00.000Z',
      stale: false,
    },
  }

  it('この1日の通報が0件でも、前の日に通報された投稿があれば、件名を「異常なし」にしない', () => {
    const mail = buildDailyOpsReportMail({ ...baseMetrics, flaggedPosts: [{ reportId: 'post-a', flags: 1 }] })
    expect(mail.subject).toContain('要確認')
    expect(mail.text).toContain('前の日に通報された投稿が 1 件あります')
    expect(buildDailyOpsReportMail({ ...baseMetrics, flaggedPosts: [] }).subject).toContain('異常なし')
  })

  it('通報された投稿が多いときは、200件まで載せて、残りの件数を書く', () => {
    const flaggedPosts = (count: number) => Array.from({ length: count }, (_, index) => ({ reportId: `post-${index}`, flags: 1 }))
    const { text } = buildDailyOpsReportMail({ ...baseMetrics, newAbuseReports24h: 203, flaggedPosts: flaggedPosts(203) })
    expect(text).toContain('reportId=post-199\n  - ほかに 3 件の投稿\n')
    expect(text).not.toContain('reportId=post-200')
    expect(buildDailyOpsReportMail({ ...baseMetrics, newAbuseReports24h: 200, flaggedPosts: flaggedPosts(200) }).text).not.toContain('ほかに')
  })

  it('通知が2回分の定期処理を超えて遅れたら警告する', () => {
    const mail = buildDailyOpsReportMail({ ...baseMetrics, delayedPushReports: 3 })
    expect(mail.hasWarnings).toBe(true)
    expect(mail.text).toContain('通知が完了していない報告が 3 件')
  })

  it('異常が無いときは「異常なし」件名になり、予算アラート対象は空', () => {
    const mail = buildDailyOpsReportMail(baseMetrics)
    expect(mail.hasWarnings).toBe(false)
    expect(mail.budgetAlertProviders).toEqual([])
    expect(mail.subject).toContain('異常なし')
    expect(mail.text).toContain('新規危険報告: 3 件')
    expect(mail.text).toContain('d1/2026-11-26.sql.gz')
  })

  it('バックアップ遅延やAPI予算超過があると「要確認」件名になり警告が並ぶ', () => {
    const mail = buildDailyOpsReportMail({
      ...baseMetrics,
      failedModerationReports: 2,
      backup: { ...baseMetrics.backup, stale: true },
      providers: [
        {
          provider: 'openai',
          totalCostUsd: 8.5,
          requestCount: 120,
          monthlyBudgetUsd: 10,
          alertThresholdPercent: 80,
          usagePercent: 85,
          alert: true,
        },
      ],
    })
    expect(mail.hasWarnings).toBe(true)
    expect(mail.budgetAlertProviders).toHaveLength(1)
    expect(mail.subject).toContain('要確認(3件)')
    expect(mail.text).toContain('AIモデレーション失敗の報告が 2 件')
    expect(mail.text).toContain('26時間以上更新されていません')
    expect(mail.text).toContain('APIコスト予算超過警告 (openai)')
  })
})
