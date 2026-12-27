import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, notExists, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import type { NotificationPreferences, NotificationTopics } from '@/lib/notifications/builders'

import { assertCan, type Actor } from '../authz'
import { getDb, type AppDb } from '../client'
import { chunkForD1, D1_MAX_BOUND_PARAMETERS } from '../d1-limits'
import {
  children,
  dangerReports,
  localSafetyAlerts,
  localAlertDistricts,
  profiles,
  pushSubscriptions,
  schoolDistrictBoundaries,
  schoolDistricts,
  userRoutes,
} from '../schema'

export const DANGER_REPORT_NOTIFICATION_STATUSES = ['approved', 'published', 'resolved'] as const
/** 学区の境界の矩形を広げる幅(度)。境界から 50m(lib/school-districts.ts)より広く取る */
const DISTRICT_SEARCH_MARGIN_DEGREES = 0.001

/**
 * 通知してよい報告か。公開の状態で、AI が承認したか運営(人)が承認したもの(UIUX改装 項目59)。
 * 審査前・審査中のものは送らない
 */
export function isDangerReportNotificationReady(report: {
  status: string
  aiModerationStatus: string | null
  humanApprovedAt?: string | null
}): boolean {
  return DANGER_REPORT_NOTIFICATION_STATUSES.includes(
    report.status as (typeof DANGER_REPORT_NOTIFICATION_STATUSES)[number],
  ) && (report.aiModerationStatus === 'approved' || Boolean(report.humanApprovedAt))
}

export function dangerReportNotificationReadyPredicate() {
  return and(
    inArray(dangerReports.status, [...DANGER_REPORT_NOTIFICATION_STATUSES]),
    or(eq(dangerReports.aiModerationStatus, 'approved'), isNotNull(dangerReports.humanApprovedAt)),
  )!
}

/** 承認された時刻(人の承認 → AI の審査 → 作成の順に使う)。通知の取りこぼしを拾う範囲に使う */
export const dangerReportApprovedAt = sql<string>`coalesce(${dangerReports.humanApprovedAt}, ${dangerReports.aiModerationCheckedAt}, ${dangerReports.createdAt})`

// Recovery is restricted to timestamped claims. Never reclaim completed ISO timestamps.
function availablePushClaim() {
  return or(isNull(dangerReports.pushNotifiedAt), sql`
    ${dangerReports.pushNotifiedAt} GLOB 'claim:[0-9]*:*'
    AND substr(${dangerReports.pushNotifiedAt}, 7, 13) < ${String(Date.now() - 30 * 60_000)}`)
}

export interface LocalAlertWriteInput {
  prefecture: string
  city: string
  category: string
  description: string
  source_url: string | null
  occurred_at: string
}

/** 1行に変数を7つ使う。D1 の1回の上限を超えないように分ける */
const ALERTS_PER_INSERT = Math.floor(D1_MAX_BOUND_PARAMETERS / 7)

export type LocalAlertCompletion = Pick<LocalAlertWriteInput, 'description' | 'source_url'> & { city: string | null }

export function createPushRepo(db: AppDb) {
  return {
    async listAlerts(actor: Actor, input: { since: string; prefecture?: string; schoolDistrictId?: string; limit?: number }) {
      assertCan(actor, 'select', 'local_safety_alerts')
      const limit = Math.min(100, Math.max(1, Math.trunc(input.limit ?? 50)))
      // 発生が時間内か、届いた(保存した)のが時間内のもの。通知は保存から24時間以内で送るので(listPendingAlerts)、
      // 発生が古くても届いたばかりのアラートは、通知から開いた一覧に出す
      const predicates = [or(gte(localSafetyAlerts.occurredAt, input.since), gte(localSafetyAlerts.createdAt, input.since))!]
      if (input.prefecture) predicates.push(eq(localSafetyAlerts.prefecture, input.prefecture))
      if (input.schoolDistrictId) predicates.push(sql`exists (select 1 from ${localAlertDistricts} where ${localAlertDistricts.alertId} = ${localSafetyAlerts.id} and ${localAlertDistricts.districtId} = ${input.schoolDistrictId})`)
      return db.select().from(localSafetyAlerts).where(and(...predicates))
        .orderBy(desc(localSafetyAlerts.occurredAt)).limit(limit)
    },

    async getSubscription(actor: Actor, endpoint: string) {
      if (actor.kind !== 'user') throw new Error('A user actor is required')
      assertCan(actor, 'select', 'push_subscriptions', { ownerId: actor.id })
      const [row] = await db.select().from(pushSubscriptions).where(and(
        eq(pushSubscriptions.userId, actor.id), eq(pushSubscriptions.endpoint, endpoint),
      )).limit(1)
      return row ?? null
    },

    async listSubscriptions(actor: Actor, input: { preference?: keyof NotificationTopics; userId?: string } = {}) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      assertCan(actor, 'select', 'push_subscriptions')
      const rows: Array<typeof pushSubscriptions.$inferSelect> = []
      const pageSize = 1_000
      for (let offset = 0; ; offset += pageSize) {
        const page = await db.select().from(pushSubscriptions)
          .where(input.userId ? eq(pushSubscriptions.userId, input.userId) : undefined)
          .limit(pageSize).offset(offset)
        rows.push(...page)
        if (page.length < pageSize) break
      }
      const key = input.preference
      if (!key) return rows
      return rows.filter((row) => key === 'weekly_digest'
        ? row.notificationPreferences[key] === true : row.notificationPreferences[key] !== false)
    },

    async upsertSubscription(actor: Actor, input: {
      endpoint: string; p256dh: string; auth: string; preferences?: Partial<NotificationPreferences>; prefecture?: string | null
    }) {
      if (actor.kind !== 'user') throw new Error('A user actor is required')
      assertCan(actor, 'insert', 'push_subscriptions', { ownerId: actor.id })
      if (!input.endpoint.startsWith('https://') || input.endpoint.length > 2_048
        || !input.p256dh || input.p256dh.length > 512 || !input.auth || input.auth.length > 512) {
        throw new RangeError('Invalid push subscription')
      }
      const now = new Date().toISOString()
      const [row] = await db.insert(pushSubscriptions).values({
        id: crypto.randomUUID(), userId: actor.id, endpoint: input.endpoint,
        p256dh: input.p256dh, auth: input.auth,
        notificationPreferences: input.preferences ?? {
          danger_reports: true, news: true, magazine: true, local_alerts: true, daily_digest: true,
        },
        prefecture: input.prefecture ?? null, createdAt: now, updatedAt: now,
      }).onConflictDoUpdate({
        target: [pushSubscriptions.userId, pushSubscriptions.endpoint],
        set: {
          p256dh: input.p256dh, auth: input.auth,
          ...(input.preferences ? { notificationPreferences: input.preferences } : {}),
          ...(input.prefecture !== undefined ? { prefecture: input.prefecture } : {}),
          updatedAt: now,
        },
      }).returning()
      return row
    },

    async patchSubscription(actor: Actor, endpoint: string, input: {
      preferences: Partial<NotificationPreferences>; prefecture?: string | null
    }) {
      if (actor.kind !== 'user') throw new Error('A user actor is required')
      assertCan(actor, 'update', 'push_subscriptions', { ownerId: actor.id })
      // 部分更新。地域・他のスイッチの変更で既存の条件を消さず、条件の保存時だけまとめて置換する。
      const previous = input.preferences.report_filter
        ? sql`json_remove(${pushSubscriptions.notificationPreferences}, '$.report_filter')`
        : pushSubscriptions.notificationPreferences
      const [row] = await db.update(pushSubscriptions).set({
        notificationPreferences: sql`json_patch(${previous}, ${JSON.stringify(input.preferences)})`,
        ...(input.prefecture !== undefined ? { prefecture: input.prefecture } : {}),
        updatedAt: new Date().toISOString(),
      }).where(and(eq(pushSubscriptions.userId, actor.id), eq(pushSubscriptions.endpoint, endpoint))).returning()
      return row ?? null
    },

    async deleteSubscription(actor: Actor, endpoint: string) {
      if (actor.kind !== 'user') throw new Error('A user actor is required')
      assertCan(actor, 'delete', 'push_subscriptions', { ownerId: actor.id })
      await db.delete(pushSubscriptions).where(and(
        eq(pushSubscriptions.userId, actor.id), eq(pushSubscriptions.endpoint, endpoint),
      ))
    },

    async deleteSubscriptionById(actor: Actor, id: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id))
    },

    /** 配信できた購読に、配信した時刻を残す(180日、更新も配信もない購読を消すときに見る。lib/retention/policy.ts) */
    async markSubscriptionsNotified(actor: Actor, ids: readonly string[], notifiedAt: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      for (const chunk of chunkForD1([...new Set(ids)])) {
        await db.update(pushSubscriptions).set({ lastNotifiedAt: notifiedAt }).where(inArray(pushSubscriptions.id, chunk))
      }
    },

    /** まだ通知していない報告のうち、since 以降に承認されたもの(作成からの時間ではなく承認からの時間で見る) */
    async listPendingReportIds(actor: Actor, since: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      return db.select({ id: dangerReports.id }).from(dangerReports).where(and(
        gte(dangerReportApprovedAt, since), availablePushClaim(),
        dangerReportNotificationReadyPredicate(),
      )).orderBy(asc(dangerReports.createdAt)).limit(500)
    },

    async claimReport(actor: Actor, reportId: string, userId?: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      const predicates = [eq(dangerReports.id, reportId)]
      if (userId) predicates.push(eq(dangerReports.userId, userId))
      const [existing] = await db.select({
        id: dangerReports.id, dangerType: dangerReports.dangerType,
        prefecture: dangerReports.prefecture, status: dangerReports.status,
        aiModerationStatus: dangerReports.aiModerationStatus, humanApprovedAt: dangerReports.humanApprovedAt,
        latitude: dangerReports.latitude,
        longitude: dangerReports.longitude, pushNotifiedAt: dangerReports.pushNotifiedAt,
      }).from(dangerReports).where(and(...predicates)).limit(1)
      if (!existing) return { status: 'not_found' as const }
      const lease = existing.pushNotifiedAt?.match(/^claim:(\d{13}):/)
      if (existing.pushNotifiedAt && (!lease || Number(lease[1]) >= Date.now() - 30 * 60_000)) {
        return { status: 'already_claimed' as const }
      }
      if (!isDangerReportNotificationReady(existing)) return { status: 'not_ready' as const }
      const claimedAt = `claim:${Date.now()}:${crypto.randomUUID()}`
      const [claimed] = await db.update(dangerReports).set({ pushNotifiedAt: claimedAt })
        .where(and(
          ...predicates,
          availablePushClaim(),
          dangerReportNotificationReadyPredicate(),
        )).returning({
          id: dangerReports.id, dangerType: dangerReports.dangerType,
          prefecture: dangerReports.prefecture,
          latitude: dangerReports.latitude, longitude: dangerReports.longitude,
        })
      return claimed
        ? { status: 'claimed' as const, report: claimed, claimedAt }
        : { status: 'not_ready' as const }
    },

    async releaseReportClaim(actor: Actor, reportId: string, claimedAt: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      await db.update(dangerReports).set({ pushNotifiedAt: null }).where(and(
        eq(dangerReports.id, reportId), eq(dangerReports.pushNotifiedAt, claimedAt),
      ))
    },

    async confirmReportClaim(actor: Actor, reportId: string, claimedAt: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      const [confirmed] = await db.update(dangerReports).set({ pushNotifiedAt: claimedAt })
        .where(and(
          eq(dangerReports.id, reportId),
          eq(dangerReports.pushNotifiedAt, claimedAt),
          dangerReportNotificationReadyPredicate(),
        )).returning({ id: dangerReports.id })
      return Boolean(confirmed)
    },

    async completeReportClaim(actor: Actor, reportId: string, claimedAt: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      const [completed] = await db.update(dangerReports).set({ pushNotifiedAt: new Date().toISOString() })
        .where(and(
          eq(dangerReports.id, reportId), eq(dangerReports.pushNotifiedAt, claimedAt),
        )).returning({ id: dangerReports.id })
      return Boolean(completed)
    },

    async listRoutesWithGeometry(actor: Actor, point: { latitude: number; longitude: number }, after = '') {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      // Conservative envelope for 300 m. Retain long and date-line routes for exact Turf checks.
      const lat = point.latitude
      const lng = point.longitude
      const dx = 0.005 / Math.max(0.00001, Math.cos(Math.min(90, Math.abs(lat) + 0.005) * Math.PI / 180))
      const candidates = sql`SELECT route_id FROM notification_bounds
        WHERE route_id > ${after} AND north - south <= 1 AND east - west <= 1
          AND south BETWEEN ${lat - 1.005} AND ${lat + 0.005} AND north >= ${lat - 0.005}
          AND (west <= ${lng + dx} AND east >= ${lng - dx}
            OR west <= ${lng + dx - 360} OR east >= ${lng - dx + 360})
        UNION ALL SELECT route_id FROM notification_bounds
          WHERE route_id > ${after} AND (north - south > 1 OR east - west > 1)
        ORDER BY route_id LIMIT 250`
      return db.select({
        id: userRoutes.id, userId: userRoutes.userId, routeGeometry: userRoutes.routeGeometry,
      }).from(userRoutes).where(sql`${userRoutes.id} IN (${candidates})`).orderBy(asc(userRoutes.id))
    },

    /**
     * 報告の地点を囲む矩形に入る小学校区の境界(地点が本当に学区の中かは呼び出し側が確かめる。
     * このリポジトリに図形の計算ライブラリを持ち込まないため)
     */
    async listDistrictBoundariesAround(actor: Actor, report: { longitude: number; latitude: number; prefecture: string | null }) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      const { longitude, latitude } = report
      if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return []
      // 境界のすぐ外の報告も、となりの学区として拾えるよう、矩形を少し広げて探す(約100m)
      const margin = DISTRICT_SEARCH_MARGIN_DEGREES
      const predicates = [
        lte(schoolDistrictBoundaries.minLng, longitude + margin), gte(schoolDistrictBoundaries.maxLng, longitude - margin),
        lte(schoolDistrictBoundaries.minLat, latitude + margin), gte(schoolDistrictBoundaries.maxLat, latitude - margin),
      ]
      if (report.prefecture) predicates.push(eq(schoolDistricts.prefecture, report.prefecture))
      return db.select({
        districtId: schoolDistrictBoundaries.districtId, name: schoolDistricts.name, geometry: schoolDistrictBoundaries.geometry,
      }).from(schoolDistrictBoundaries)
        .innerJoin(schoolDistricts, eq(schoolDistricts.id, schoolDistrictBoundaries.districtId))
        .where(and(...predicates))
    },

    /**
     * 指定の小学校区にお子さまを登録している人のうち、通学路の道すじで 300m の判定ができない人(UIUX改装 項目59):
     * 「粗く保存」を選んだ人と、道すじを保存していない人(短くて保存できない通学路だけ・通学路が無い)。学区単位で知らせる
     */
    async listDistrictNotificationUsers(actor: Actor, districtIds: readonly string[]) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      if (districtIds.length === 0) return []
      const routeLine = db.select({ id: userRoutes.id }).from(userRoutes)
        .where(and(eq(userRoutes.userId, children.userId), isNotNull(userRoutes.routeGeometry)))
      const rows = await db.selectDistinct({ userId: children.userId, districtId: children.schoolDistrictId }).from(children)
        .leftJoin(profiles, eq(profiles.id, children.userId))
        .where(and(
          inArray(children.schoolDistrictId, [...districtIds]),
          or(eq(profiles.locationPrecision, 'coarse'), notExists(routeLine)),
        ))
      return rows.flatMap((row) => (row.districtId ? [{ userId: row.userId, districtId: row.districtId }] : []))
    },

    async listPendingAlerts(actor: Actor, since: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      return db.select({
        id: localSafetyAlerts.id, prefecture: localSafetyAlerts.prefecture, category: localSafetyAlerts.category,
      }).from(localSafetyAlerts).where(and(
        gte(localSafetyAlerts.createdAt, since), isNull(localSafetyAlerts.pushNotifiedAt),
      )).orderBy(asc(localSafetyAlerts.createdAt)).limit(500)
    },

    async claimAlert(actor: Actor, alertId: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      const [existing] = await db.select().from(localSafetyAlerts)
        .where(eq(localSafetyAlerts.id, alertId)).limit(1)
      if (!existing) return { status: 'not_found' as const }
      if (existing.pushNotifiedAt) return { status: 'already_claimed' as const }
      if (!['suspicious', 'voice_call'].includes(existing.category)) return { status: 'skip' as const }
      const claimedAt = new Date().toISOString()
      const [claimed] = await db.update(localSafetyAlerts).set({ pushNotifiedAt: claimedAt })
        .where(and(eq(localSafetyAlerts.id, alertId), isNull(localSafetyAlerts.pushNotifiedAt))).returning()
      return claimed
        ? { status: 'claimed' as const, alert: claimed, claimedAt }
        : { status: 'already_claimed' as const }
    },

    async releaseAlertClaim(actor: Actor, alertId: string, claimedAt: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      await db.update(localSafetyAlerts).set({ pushNotifiedAt: null }).where(and(
        eq(localSafetyAlerts.id, alertId), eq(localSafetyAlerts.pushNotifiedAt, claimedAt),
      ))
    },

    async insertAlerts(actor: Actor, alerts: readonly LocalAlertWriteInput[]) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      assertCan(actor, 'insert', 'local_safety_alerts')
      const inserted: { id: string }[] = []
      for (const chunk of chunkForD1(alerts, ALERTS_PER_INSERT)) {
        inserted.push(...await db.insert(localSafetyAlerts).values(chunk.map((alert) => ({
          id: crypto.randomUUID(), prefecture: alert.prefecture, city: alert.city || null,
          category: alert.category, description: alert.description,
          sourceUrl: alert.source_url, occurredAt: alert.occurred_at,
        }))).onConflictDoNothing().returning({ id: localSafetyAlerts.id }))
      }
      return inserted
    },

    /** 集めた事案と見比べる、保存済みの事案。発生時刻が同じものだけをまとめるので、時刻の範囲でしぼる(lib/local-alert-dedupe.ts) */
    async listAlertsBetween(actor: Actor, input: { prefectures: readonly string[]; from: string; to: string }) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      return db.select({
        id: localSafetyAlerts.id, prefecture: localSafetyAlerts.prefecture, city: localSafetyAlerts.city,
        category: localSafetyAlerts.category, description: localSafetyAlerts.description,
        source_url: localSafetyAlerts.sourceUrl, occurred_at: localSafetyAlerts.occurredAt, created_at: localSafetyAlerts.createdAt,
      }).from(localSafetyAlerts).where(and(
        inArray(localSafetyAlerts.prefecture, [...input.prefectures]),
        gte(localSafetyAlerts.occurredAt, input.from), lte(localSafetyAlerts.occurredAt, input.to),
      )).orderBy(asc(localSafetyAlerts.occurredAt))
    },

    /** 保存済みの事案に、あとから分かった市区町村・説明・出典を書き足す。知らせた印は変えないので、もう一度通知することはない */
    async completeAlert(actor: Actor, id: string, input: LocalAlertCompletion) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      assertCan(actor, 'update', 'local_safety_alerts')
      // 県・市区町村・時刻が同じ別の行があると、表の一意の条件で失敗する。そのときは書き足さない
      const twin = alias(localSafetyAlerts, 'twin')
      const sameSpot = input.city === null ? undefined : notExists(db.select({ id: twin.id }).from(twin).where(and(
        eq(twin.prefecture, localSafetyAlerts.prefecture), eq(twin.city, input.city),
        eq(twin.occurredAt, localSafetyAlerts.occurredAt), sql`${twin.id} <> ${id}`,
      )))
      const updated = await db.update(localSafetyAlerts).set({ city: input.city, description: input.description, sourceUrl: input.source_url })
        .where(and(eq(localSafetyAlerts.id, id), sameSpot)).returning({ id: localSafetyAlerts.id })
      return updated.length > 0
    },

    /** 週次まとめは地域ごとの件数だけを集計する。未審査の報告・正確な位置・通学路を含めない。 */
    async weeklyCounts(actor: Actor, since: string, until: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      const reports = await db.select({
        prefecture: dangerReports.prefecture, total: sql<number>`count(*)`,
      }).from(dangerReports).where(and(
        dangerReportNotificationReadyPredicate(), gte(dangerReportApprovedAt, since),
        sql`${dangerReportApprovedAt} < ${until}`,
      )).groupBy(dangerReports.prefecture)
      const alerts = await db.select({
        prefecture: localSafetyAlerts.prefecture, total: sql<number>`count(*)`,
      }).from(localSafetyAlerts).where(and(
        gte(localSafetyAlerts.occurredAt, since), sql`${localSafetyAlerts.occurredAt} < ${until}`,
      )).groupBy(localSafetyAlerts.prefecture)
      return { reports, alerts }
    },

    async listDigestAlerts(actor: Actor, since: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      const rows: Array<{ prefecture: string }> = []
      const pageSize = 1_000
      for (let offset = 0; ; offset += pageSize) {
        const page = await db.select({ prefecture: localSafetyAlerts.prefecture }).from(localSafetyAlerts)
          .where(gte(localSafetyAlerts.occurredAt, since)).limit(pageSize).offset(offset)
        rows.push(...page)
        if (page.length < pageSize) return rows
      }
    },

    async coverPendingAlerts(actor: Actor, since: string, notifiedAt: string) {
      if (actor.kind !== 'service') throw new Error('Service actor is required')
      return db.update(localSafetyAlerts).set({ pushNotifiedAt: notifiedAt }).where(and(
        isNull(localSafetyAlerts.pushNotifiedAt), gte(localSafetyAlerts.createdAt, since),
      )).returning({ id: localSafetyAlerts.id })
    },
  }
}

export function listLocalSafetyAlerts(actor: Actor, input: { since: string; prefecture?: string; schoolDistrictId?: string; limit?: number }) { return createPushRepo(getDb()).listAlerts(actor, input) }
export function getPushSubscription(actor: Actor, endpoint: string) { return createPushRepo(getDb()).getSubscription(actor, endpoint) }
export function listPushSubscriptions(actor: Actor, input?: { preference?: keyof NotificationTopics; userId?: string }) { return createPushRepo(getDb()).listSubscriptions(actor, input) }
export function upsertPushSubscription(actor: Actor, input: Parameters<ReturnType<typeof createPushRepo>['upsertSubscription']>[1]) { return createPushRepo(getDb()).upsertSubscription(actor, input) }
export function patchPushSubscription(actor: Actor, endpoint: string, input: Parameters<ReturnType<typeof createPushRepo>['patchSubscription']>[2]) { return createPushRepo(getDb()).patchSubscription(actor, endpoint, input) }
export function deletePushSubscription(actor: Actor, endpoint: string) { return createPushRepo(getDb()).deleteSubscription(actor, endpoint) }
export function deletePushSubscriptionById(actor: Actor, id: string) { return createPushRepo(getDb()).deleteSubscriptionById(actor, id) }
export function markPushSubscriptionsNotified(actor: Actor, ids: readonly string[], notifiedAt: string) {
  return createPushRepo(getDb()).markSubscriptionsNotified(actor, ids, notifiedAt)
}
export function listPendingDangerReportIds(actor: Actor, since: string) { return createPushRepo(getDb()).listPendingReportIds(actor, since) }
export function claimDangerReport(actor: Actor, reportId: string, userId?: string) { return createPushRepo(getDb()).claimReport(actor, reportId, userId) }
export function releaseDangerReportClaim(actor: Actor, reportId: string, claimedAt: string) { return createPushRepo(getDb()).releaseReportClaim(actor, reportId, claimedAt) }
export function confirmDangerReportClaim(actor: Actor, reportId: string, claimedAt: string) { return createPushRepo(getDb()).confirmReportClaim(actor, reportId, claimedAt) }
export function completeDangerReportClaim(actor: Actor, reportId: string, claimedAt: string) { return createPushRepo(getDb()).completeReportClaim(actor, reportId, claimedAt) }
export function listNotificationRoutes(actor: Actor, point: { latitude: number; longitude: number }, after?: string) {
  return createPushRepo(getDb()).listRoutesWithGeometry(actor, point, after)
}
export function listDistrictBoundariesAround(actor: Actor, report: { longitude: number; latitude: number; prefecture: string | null }) {
  return createPushRepo(getDb()).listDistrictBoundariesAround(actor, report)
}
export function listDistrictNotificationUsers(actor: Actor, districtIds: readonly string[]) {
  return createPushRepo(getDb()).listDistrictNotificationUsers(actor, districtIds)
}
export function listPendingLocalAlerts(actor: Actor, since: string) { return createPushRepo(getDb()).listPendingAlerts(actor, since) }
export function claimLocalAlert(actor: Actor, alertId: string) { return createPushRepo(getDb()).claimAlert(actor, alertId) }
export function releaseLocalAlertClaim(actor: Actor, alertId: string, claimedAt: string) { return createPushRepo(getDb()).releaseAlertClaim(actor, alertId, claimedAt) }
export function insertLocalAlerts(actor: Actor, alerts: readonly LocalAlertWriteInput[]) { return createPushRepo(getDb()).insertAlerts(actor, alerts) }
export function listLocalAlertsBetween(actor: Actor, input: { prefectures: readonly string[]; from: string; to: string }) { return createPushRepo(getDb()).listAlertsBetween(actor, input) }
export function completeLocalAlert(actor: Actor, id: string, input: LocalAlertCompletion) { return createPushRepo(getDb()).completeAlert(actor, id, input) }
export function listDigestLocalAlerts(actor: Actor, since: string) { return createPushRepo(getDb()).listDigestAlerts(actor, since) }
export function getWeeklyCounts(actor: Actor, since: string, until: string) { return createPushRepo(getDb()).weeklyCounts(actor, since, until) }
export function coverPendingLocalAlerts(actor: Actor, since: string, notifiedAt: string) { return createPushRepo(getDb()).coverPendingAlerts(actor, since, notifiedAt) }
