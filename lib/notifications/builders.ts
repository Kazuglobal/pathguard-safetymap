/**
 * 通知ビルダー
 *
 * Supabase notifications テーブルへのINSERT用オブジェクトと
 * Web Pushペイロードの両方を構築するユーティリティ
 */

import { BRAND } from '../brand'
import { buildRegionNewsUrl } from '../user-region'
import type { ReportFilter } from './report-filters'

export interface NotificationTopics {
  danger_reports: boolean
  news: boolean
  magazine: boolean
  local_alerts: boolean
  /** 朝のダイジェスト通知（毎朝7:30 JST・1日1通）。未設定はオプトイン扱い（送信する） */
  daily_digest?: boolean
  /** 地域の週次まとめは明示的にオンにした購読だけに届ける。 */
  weekly_digest?: boolean
}

export interface NotificationPreferences extends NotificationTopics {
  report_filter?: ReportFilter
}

export interface PushPayload {
  title: string
  body: string
  icon: string
  badge: string
  tag: string
  data: {
    url: string
    type: keyof NotificationTopics
  }
}

export const ROUTE_REPORT_NOTIFICATION_TYPE = "route_report"

export function getNotificationTypeLabel(type: string): string | null {
  if (type === ROUTE_REPORT_NOTIFICATION_TYPE) {
    return "通学路更新"
  }
  return null
}

export function buildRouteReportNotification(params: {
  userId: string
  reportId: string
  reportTitle: string
  routeId?: string | null
  routeName?: string | null
}) {
  const routeLabel = params.routeName?.trim() || "通学路"

  return {
    user_id: params.userId,
    type: ROUTE_REPORT_NOTIFICATION_TYPE,
    title: `${routeLabel}に新しい危険報告があります`,
    content: `「${params.reportTitle}」として報告されました。家族にも共有して見直してください。`,
    link: params.routeId ? `/map?routeId=${params.routeId}` : "/map",
    is_read: false,
  }
}

/** 学区の名前(多くは学校名)を「〇〇小学校の学区」にする。すでに「学区・校区」で終わる名前はそのまま */
export function districtAreaLabel(name: string): string {
  const trimmed = name.trim()
  return /(学区|校区)$/.test(trimmed) ? trimmed : `${trimmed}の学区`
}

export function buildDangerReportPushPayload(params: {
  reportId: string
  dangerType: string
  prefecture?: string | null
  /**
   * 道すじで判定できない人には、通学路ではなく小学校区で知らせる。学区のデータの名前は学校名
   * (例: 千代田区立番町小学校)なので、「〇〇小学校の学区で」と書く(学校そのものの危険に読めないように)
   */
  areaLabel?: string | null
}): PushPayload {
  const dangerTypeLabels: Record<string, string> = {
    traffic: "交通危険",
    crime: "防犯上の危険",
    suspicious: "不審者情報",
    disaster: "災害危険",
    construction: "工事中の危険",
    other: "通学路の危険",
  }
  const dangerLabel = dangerTypeLabels[params.dangerType] ?? "通学路の危険"
  return {
    title: params.areaLabel ? `${districtAreaLabel(params.areaLabel)}で危険報告` : "近隣の通学路に危険報告",
    body: `${dangerLabel}に関する新しい報告が公開されました。`,
    icon: '/apple-touch-icon.png',
    badge: '/apple-touch-icon.png',
    tag: `danger-report-${params.reportId}`,
    data: {
      url: `/map?reportId=${params.reportId}`,
      type: 'danger_reports',
    },
  }
}

/**
 * 不審者情報のAI一次審査の結果を投稿者本人へ知らせる通知。
 *
 * ロック画面に出るため、審査理由(個人情報検出等)は本文に含めない。
 * 詳細な理由はアプリ内の報告詳細(getReportStatusPresentation)で見せる。
 */
export function buildModerationResultPushPayload(params: {
  reportId: string
  verdictStatus: "approved" | "needs_review" | "escalated" | "rejected"
}): PushPayload {
  const content = {
    approved: {
      title: "報告が公開されました",
      body: "ご報告ありがとうございます。不審者情報が地図に公開されました。",
    },
    needs_review: {
      title: "報告を確認しています",
      body: "いただいた報告は追加の確認が必要と判定されました。結果までお待ちください。",
    },
    escalated: {
      title: "報告を確認しています",
      body: "いただいた報告は追加の確認が必要と判定されました。結果までお待ちください。",
    },
    rejected: {
      title: "報告は公開されませんでした",
      body: "審査の結果、公開を見送りました。理由はアプリの報告詳細で確認できます。",
    },
  }[params.verdictStatus]

  return {
    ...content,
    icon: '/apple-touch-icon.png',
    badge: '/apple-touch-icon.png',
    tag: `moderation-result-${params.reportId}`,
    data: {
      url: `/map?reportId=${params.reportId}`,
      type: 'danger_reports',
    },
  }
}

export function buildEscalationPushPayload(params: {
  reportId: string
}): PushPayload {
  return {
    title: "優先確認が必要な危険報告",
    body: "AI一次審査で、管理者による早急な確認が必要な報告を検出しました。",
    icon: "/apple-touch-icon.png",
    badge: "/apple-touch-icon.png",
    tag: `moderation-escalation-${params.reportId}`,
    data: {
      url: `/admin/reports?reportId=${params.reportId}&queue=escalated`,
      type: "danger_reports",
    },
  }
}

export function buildModerationOperationalAlertPushPayload(params: {
  reasons: Array<"fallback_rate" | "pending_backlog">
  fallbackRate: number
  pendingUnmoderated: number
}): PushPayload {
  const details: string[] = []
  if (params.reasons.includes("fallback_rate")) {
    details.push(
      `24時間のAI失敗率 ${Math.round(params.fallbackRate * 100)}%`,
    )
  }
  if (params.reasons.includes("pending_backlog")) {
    details.push(`未審査の滞留 ${params.pendingUnmoderated}件`)
  }

  return {
    title: "AI一次審査の運用確認が必要です",
    body: `${details.join("、")}。モードと監査ログを確認してください。`,
    icon: "/apple-touch-icon.png",
    badge: "/apple-touch-icon.png",
    tag: "danger-moderation-operational-alert",
    data: {
      url: "/admin/reports",
      type: "danger_reports",
    },
  }
}

export function buildNewsPushPayload(params: {
  slug: string
  title: string
}): PushPayload {
  return {
    title: BRAND.news,
    body: params.title,
    icon: '/apple-touch-icon.png',
    badge: '/apple-touch-icon.png',
    tag: `news-${params.slug}`,
    data: {
      url: `/school-route-news/${params.slug}`,
      type: 'news',
    },
  }
}

export type LocalAlertCategory = 'suspicious' | 'voice_call' | 'following' | 'other'

export const LOCAL_ALERT_CATEGORY_LABELS: Record<LocalAlertCategory, string> = {
  suspicious: '不審者情報',
  voice_call: '声かけ事案',
  following: 'つきまとい',
  other: 'その他',
} as const

export function buildLocalAlertPushPayload(params: {
  alertId: string
  category: LocalAlertCategory
  prefecture: string
  city: string | null
  description: string
}): PushPayload {
  const location = params.city
    ? `${params.prefecture} ${params.city}`
    : params.prefecture
  const categoryLabel = LOCAL_ALERT_CATEGORY_LABELS[params.category]
  const body = params.description.length > 80
    ? `${params.description.slice(0, 80)}…`
    : params.description

  return {
    title: `【速報】${location}で${categoryLabel}`,
    body,
    icon: '/apple-touch-icon.png',
    badge: '/apple-touch-icon.png',
    tag: `local-alert-${params.alertId}`,
    data: {
      // アラートは地域ごとの一覧(安全ニュースの「あなたの地域」)で見られる。個別のページはない
      url: buildRegionNewsUrl(params.prefecture),
      type: 'local_alerts',
    },
  }
}

/**
 * 同一都道府県でアラートが集中した際のまとめ通知（バースト抑制）。
 * 個別に何通も送る代わりに1通へ束ねて通知疲れを防ぐ。
 */
export function buildLocalAlertBatchPushPayload(params: {
  prefecture: string
  count: number
  latestAlertId: string
}): PushPayload {
  return {
    title: `【速報】${params.prefecture}で新しい事案${params.count}件`,
    body: '直近2時間に複数の情報が届いています。アプリでまとめて確認できます。',
    icon: '/apple-touch-icon.png',
    badge: '/apple-touch-icon.png',
    tag: `local-alert-batch-${params.latestAlertId}`,
    data: {
      url: buildRegionNewsUrl(params.prefecture),
      type: 'local_alerts',
    },
  }
}

/**
 * 朝のダイジェスト通知（毎朝7:30 JST・1日1通）。
 * 0件の日も「安心」を届ける（完了感・恐怖に頼らないリテンションの一部）。
 * prefecture / localAlertCount を渡すと地域別の文面になる（自分ごと化）。
 */
export function buildDailyDigestPushPayload(params: {
  date: string
  newsCount: number
  alertCount: number
  prefecture?: string | null
  localAlertCount?: number
}): PushPayload {
  const total = params.newsCount + params.alertCount
  const regional = params.prefecture != null && params.localAlertCount !== undefined

  let body: string
  if (total === 0) {
    body = 'この24時間、新しい事案の情報はありません。いつもどおりの朝です。'
  } else if (regional && params.localAlertCount! > 0) {
    body = `昨日から今朝までに全国で${total}件・${params.prefecture}で${params.localAlertCount}件の通学路情報。1分でチェックしましょう。`
  } else if (regional) {
    body = `昨日から今朝までに全国で${total}件。${params.prefecture}では新しい事案はありません。`
  } else {
    body = `昨日から今朝までに全国で${total}件の通学路情報があります。1分でチェックしましょう。`
  }

  return {
    title: 'けさの通学路ダイジェスト',
    body,
    icon: '/apple-touch-icon.png',
    badge: '/apple-touch-icon.png',
    tag: `daily-digest-${params.date}`,
    data: {
      url: regional ? buildRegionNewsUrl(params.prefecture) : '/school-route-news',
      type: 'daily_digest',
    },
  }
}

export function buildWeeklyDigestPushPayload(params: {
  date: string
  prefecture: string | null
  reports: number
  alerts: number
}): PushPayload {
  return {
    title: `${params.prefecture ?? '全国'}の通学路・週次まとめ`,
    body: `過去7日間の新しい公開報告は${params.reports}件、地域の安全アラートは${params.alerts}件です。今週の注意点を親子で確認しましょう。`,
    icon: '/apple-touch-icon.png',
    badge: '/apple-touch-icon.png',
    tag: `weekly-digest-${params.date}`,
    data: { url: params.prefecture ? buildRegionNewsUrl(params.prefecture) : '/school-route-news', type: 'weekly_digest' },
  }
}

export function buildMagazinePushPayload(params: {
  slug: string
  title: string
}): PushPayload {
  return {
    title: `${BRAND.magazine} の新着`,
    body: params.title,
    icon: '/apple-touch-icon.png',
    badge: '/apple-touch-icon.png',
    tag: `magazine-${params.slug}`,
    data: {
      url: `/safe-magazine/${params.slug}`,
      type: 'magazine',
    },
  }
}
