import { NextResponse } from 'next/server'

import { MAX_PROCESSED_IMAGES } from '@/lib/danger-report/image-limits'

/**
 * Upstash Redis ベースのサーバーレス対応分散レート制限
 *
 * 課金APIは、設定やUpstashを利用できないときはすべての環境で停止する。
 * その他の制限は本番で停止し、開発時は既存のフォールバックを使う。
 */

/**
 * success=false のうち unavailable=true は「超えた」のではなく「Upstash に問い合わせられなかった」
 * (本番で止める側に倒した結果)。ほかの必須の制限を持つルート(危険箇所の報告は D1 の割り当て)は、
 * これを見て先へ進めてよい。ほかのルートは success だけを見て 429 にする。
 */
export type RateLimitResult = {
  success: boolean
  reset?: number
  unavailable?: boolean
  /** 1 人の 1 日の枠を使い切った(日本時間の 0 時に戻る)。1 分に多すぎるときや、アプリ全体の上限では付けない。 */
  daily?: boolean
}
export type PaidApiKind = 'ai' | 'mapbox' | 'image-processing'

let Ratelimit: typeof import('@upstash/ratelimit').Ratelimit | null = null
let Redis: typeof import('@upstash/redis').Redis | null = null
const reportedFallbacks = new Set<string>()

type RateLimitFallbackReason = 'missing_configuration' | 'module_import_failed' | 'upstash_error'
type UpstashModules = {
  Ratelimit: typeof import('@upstash/ratelimit').Ratelimit
  Redis: typeof import('@upstash/redis').Redis
}
type ModuleLoadResult =
  | { modules: UpstashModules; error?: never }
  | { modules: null; error: unknown }

async function getModules(): Promise<ModuleLoadResult> {
  if (Ratelimit && Redis) return { modules: { Ratelimit, Redis } }
  try {
    const [rl, r] = await Promise.all([
      import('@upstash/ratelimit'),
      import('@upstash/redis'),
    ])
    Ratelimit = rl.Ratelimit
    Redis = r.Redis
    return { modules: { Ratelimit, Redis } }
  } catch (error) {
    return { modules: null, error }
  }
}

function fallbackResult(
  reason: RateLimitFallbackReason,
  error?: unknown,
  requireBackend = false,
): RateLimitResult {
  const failClosed = requireBackend || process.env.NODE_ENV === 'production'
  const mode = failClosed ? 'fail_closed' : 'fail_open'
  const key = `${reason}:${mode}`
  if (!reportedFallbacks.has(key)) {
    reportedFallbacks.add(key)
    console.error(JSON.stringify({
      event: 'rate_limit_fallback',
      reason,
      mode,
    }))
    void reportFallbackToSentry(reason, failClosed, error)
  }
  return { success: !failClosed }
}

async function reportFallbackToSentry(
  reason: RateLimitFallbackReason,
  failClosed: boolean,
  error?: unknown,
): Promise<void> {
  try {
    const Sentry = await import('@sentry/nextjs')
    const context = {
      level: 'error' as const,
      tags: {
        component: 'rate_limit',
        rate_limit_fallback_reason: reason,
        rate_limit_fallback_mode: failClosed ? 'fail_closed' : 'fail_open',
      },
    }
    if (error !== undefined) {
      Sentry.captureException?.(error, context)
    } else {
      Sentry.captureMessage?.(`rate_limit_fallback:${reason}`, context)
    }
  } catch {
    // The structured console error above remains available when Sentry is unavailable.
  }
}

/**
 * Upstash の失敗を、ログと Sentry に出せる形にする(例: "ERR max daily request limit exceeded")。
 * - SDK は HTTP のエラーの文面に「, command was: [送ったコマンド]」を付け、そこにキー
 *   (利用者 ID・IP を含む)が入るので、そこから後ろは落とす
 * - 接続先の URL・ホスト名・トークンが文面に入っていても伏せる
 */
function sanitizeUpstashError(error: unknown): { name: string; message: string } {
  const name = error instanceof Error ? error.name : typeof error
  const raw = (error instanceof Error ? error.message : String(error)).replace(/,?\s*command was:[\s\S]*$/i, '')
  const secrets = [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN]
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value))
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim()
  if (url) {
    try {
      secrets.push(new URL(url).host)
    } catch {
      // URL として読めなければ、そのままの文字列だけを伏せる
    }
  }
  const message = secrets
    .sort((a, b) => b.length - a.length)
    .reduce((text, secret) => text.split(secret).join('[redacted]'), raw)
    .slice(0, 300)
  return { name, message }
}

/**
 * Upstash への問い合わせが失敗したとき(上限超え・認証・通信・時間切れなど)。
 * 例外を外へ投げると呼び出し元のルートが HTTP 500 になるので、設定が無いときと同じ方針
 * で扱う。原因を調べられるよう、失敗のたびに種類と文面をログに出す
 * (利用者の ID・IP・接続先は出さない。Sentry にも同じ伏せた文面だけを渡す)。
 */
function upstashFailure(where: string, error: unknown, requireBackend = false): RateLimitResult {
  const safe = sanitizeUpstashError(error)
  console.error(JSON.stringify({
    event: 'rate_limit_upstash_error',
    where,
    error: `${safe.name}: ${safe.message}`,
  }))
  const result = fallbackResult(
    'upstash_error', Object.assign(new Error(safe.message), { name: safe.name }), requireBackend,
  )
  return result.success ? result : { ...result, unavailable: true }
}

function redisOptions(): { url: string; token: string } {
  return {
    url: process.env.UPSTASH_REDIS_REST_URL?.trim() ?? '',
    token: process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ?? '',
  }
}

function isConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() &&
      process.env.UPSTASH_REDIS_REST_TOKEN?.trim(),
  )
}

function rateLimitPrefix(prefix: string): string {
  // A shared free-tier Redis database is safe to use across environments only
  // when every environment uses an isolated, explicit key namespace.
  const namespace = process.env.RATE_LIMIT_NAMESPACE?.trim()
  if (!namespace || !/^[a-z0-9][a-z0-9:_-]*$/i.test(namespace)) {
    return `production:${prefix}`
  }
  return `${namespace}:${prefix}`
}

async function checkLimit(
  prefix: string,
  identifier: string,
  requests: number,
  windowSeconds: number,
  { cost, requireBackend = false }: { cost?: number; requireBackend?: boolean } = {},
): Promise<RateLimitResult> {
  if (!isConfigured()) {
    return fallbackResult('missing_configuration', undefined, requireBackend)
  }

  const loaded = await getModules()
  if (!loaded.modules) return fallbackResult('module_import_failed', loaded.error, requireBackend)
  const { Ratelimit: RL, Redis: R } = loaded.modules

  let outcome: { success: boolean; reset: number; reason?: string }
  try {
    // 接続先の値がおかしいと生成の時点で投げる(UrlError)ので、生成もここに入れる
    const ratelimit = new RL({
      redis: new R(redisOptions()),
      limiter: RL.slidingWindow(requests, `${windowSeconds} s`),
      prefix: rateLimitPrefix(prefix),
    })
    outcome = cost === undefined
      ? await ratelimit.limit(identifier)
      : await ratelimit.limit(identifier, { rate: cost })
  } catch (error) {
    return upstashFailure(prefix, error, requireBackend)
  }
  // ratelimit は Upstash が既定 5 秒以内に返事をしないと例外ではなく success: true(reason: 'timeout')を返す。
  // それでは本番でも制限なしになるので、失敗として扱う。
  if (outcome.reason === 'timeout') {
    return upstashFailure(prefix, new Error('Upstash rate limit timed out'), requireBackend)
  }
  if (outcome.success) return { success: true }
  return { success: false, reset: outcome.reset }
}

/** 汎用API: 60リクエスト/分 */
export async function checkApiRateLimit(
  identifier: string,
  { requireBackend = false }: { requireBackend?: boolean } = {},
): Promise<RateLimitResult> {
  const isMapbox = /^mapbox-(directions|matrix|tilequery):/.test(identifier)
  const blocked = isMapbox && localBudgetRejection('mapbox')
  if (blocked) return blocked
  const result = await checkLimit('api', identifier, 60, 60, { requireBackend })
  return result.success && isMapbox
    ? checkSharedBudget('mapbox') : result
}

/** お問い合わせ: 5件/10分(未ログインでも送れるので、IP ごとに厳しめに制限する) */
export async function checkContactRateLimit(identifier: string): Promise<RateLimitResult> {
  return checkLimit('contact', identifier, 5, 600)
}

/**
 * 不適切な投稿の通報を、運営へすぐ知らせるメール: 24時間に1人5通・全体20通。
 * 通報の行を数えると、投稿の削除や退会で行が消えたときに数が戻るので、送る数をここで数える。
 * 断った分は数に入らない(全体の上限で断ったときだけは、1人の枠が1つ減る)。
 * 1人の大量の通報で全体の枠を使い切らないよう、先に1人の枠を見る。
 */
export async function checkAbuseReportMailLimit(userId: string): Promise<RateLimitResult> {
  const day = 24 * 60 * 60
  const person = await checkLimit('abuse-report-mail', `user:${userId}`, 5, day)
  return person.success ? checkLimit('abuse-report-mail', 'all', 20, day) : person
}

/** Gemini API: 10リクエスト/分 */
export async function checkGeminiRateLimit(identifier: string): Promise<RateLimitResult> {
  const blocked = localBudgetRejection('ai')
  if (blocked) return blocked
  const result = await checkLimit('gemini', identifier, 10, 60, { requireBackend: true })
  return result.success ? checkSharedBudget('ai') : result
}

/** きけんハンターの写真解析: 1 人 1 分 10 枚。写真を読み込む前に確かめる。1 日の枠は reserveHunterAnalysis で引く。 */
export async function checkHunterAnalyzeRateLimit(userId: string): Promise<RateLimitResult> {
  return localBudgetRejection('ai') ?? checkLimit('gemini', `hunter-analyze:${userId}`, 10, 60, { requireBackend: true })
}

/** 両方の写真解析ルートで共有する、ボディ読込前の20リクエスト/分。 */
export async function checkHazardAnalysisUploadRateLimit(userId: string): Promise<RateLimitResult> {
  const blocked = localBudgetRejection('ai')
  if (blocked) return blocked
  return checkLimit('hazard-analysis-upload', userId, 20, 60, { requireBackend: true })
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000
const PAID_API_POLICY: Record<PaidApiKind, {
  perMinute: number
  daily: number
  dailyEnv: string
}> = {
  ai: { perMinute: 10, daily: 30, dailyEnv: 'AI_DAILY_RATE_LIMIT' },
  mapbox: { perMinute: 60, daily: 300, dailyEnv: 'MAPBOX_DAILY_RATE_LIMIT' },
  'image-processing': {
    // 1 件の報告の写真(元の写真 1 枚と加工画像)を、続けて送り切れる数
    perMinute: 1 + MAX_PROCESSED_IMAGES,
    daily: 50,
    dailyEnv: 'IMAGE_PROCESS_DAILY_RATE_LIMIT',
  },
}

// Check every window before incrementing any counter. KEYS and (limit, reset) pairs
// are ordered from shortest to longest, so a rejection returns its latest reset.
const BUDGET_SCRIPT = `
local cost = tonumber(ARGV[1])
local warning = 0
for i = #KEYS, 1, -1 do
  local current = tonumber(redis.call('GET', KEYS[i]) or '0')
  local maximum = tonumber(ARGV[2*i])
  if current + cost > maximum then return {0, i} end
  if current < maximum * 0.8 and current + cost >= maximum * 0.8 then warning = i end
end
for i = 1, #KEYS do
  redis.call('INCRBY', KEYS[i], cost)
  redis.call('PEXPIREAT', KEYS[i], tonumber(ARGV[2*i+1]))
end
return {1, 0, warning}
`

type Window = { key: string; limit: number; reset: number; label: string }

/**
 * 設定が無くても効かせる上限。きけんハンターの写真の切り出しは Cloudflare Images の変換を使う。
 * 無料プランの変換は月 5,000 回までで、使い切ると投稿写真の加工まで失敗する(エラー 9422)ので、取り分を決めておく。
 */
const DEFAULT_SHARED_UNITS: Readonly<Record<string, string>> = { GLOBAL_HUNTER_CROP_MONTH_UNITS: '2000' }
/** 1 人が 1 日に切り出せる枚数(写真 20 枚ほど)。1 人で全員の 1 か月分を使い切らないため。 */
const HUNTER_CROP_USER_DAILY = 120
/** 1 人が 1 日に解析できる写真の枚数。HUNTER_ANALYZE_DAILY_RATE_LIMIT で変えられる。 */
const HUNTER_ANALYZE_USER_DAILY = '20'
/** 共用のデモのアカウント(lib/auth/demo-account.ts)は、来た人みんなで分けるので 5 人ぶんにする。 */
const HUNTER_ANALYZE_DEMO_PEOPLE = 5

/** 上限の設定を読む。0 は停止。数として読めない値も停止にする(上限が外れたまま動かない)。 */
function unitLimit(raw: string): number {
  return /^\d+$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : 0
}

function sharedWindows(kind: string, now: number): Window[] {
  const { date, reset } = jstDailyWindow(now)
  const local = new Date(now + JST_OFFSET_MS)
  const monthReset = Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1) - JST_OFFSET_MS
  const windows: Window[] = []
  for (const [label, period, expiry] of [
    ['MINUTE', Math.floor(now / 60000), now - now % 60000 + 60000],
    ['DAY', date, reset],
    ['MONTH', date.slice(0, 7), monthReset],
  ] as const) {
    const name = `GLOBAL_${kind.toUpperCase().replaceAll('-', '_')}_${label}_UNITS`
    const raw = process.env[name] ?? DEFAULT_SHARED_UNITS[name]
    if (raw === undefined) continue
    windows.push({ label, limit: unitLimit(raw), reset: expiry, key: rateLimitPrefix(`shared:${kind}:${label}:${period}`) })
  }
  return windows
}

// An explicitly disabled or undersized window can reject locally before the
// per-user limiter contacts Redis. The atomic check still runs for other calls.
function localBudgetRejection(kind: string, cost = 1): RateLimitResult | undefined {
  const blocked = sharedWindows(kind, Date.now()).filter(w => w.limit < cost)
  if (blocked.length) return { success: false, reset: Math.max(...blocked.map(w => w.reset)) }
}

export function reserveModerationBudget(cost: number) {
  if (!Number.isSafeInteger(cost) || cost <= 0) throw new RangeError('Invalid moderation cost')
  return checkSharedBudget('ai', cost)
}

/**
 * きけんハンターの写真の切り出しを count 枚ぶん取り置く。投稿写真の加工(image-processing)の枠は減らさない。
 * 使い切ったら切り出しだけをやめる(解析は写真全体で続ける)。
 */
export async function reserveHunterCrops(count: number, userId: string): Promise<RateLimitResult> {
  const { date, reset } = jstDailyWindow(Date.now())
  return localBudgetRejection('image-processing') ?? checkSharedBudget('hunter-crop', count, {
    key: rateLimitPrefix(`paid:daily:hunter-crop:${date}:${userId}`),
    limit: HUNTER_CROP_USER_DAILY, reset, label: 'user',
  })
}

/**
 * きけんハンターの写真解析の枠を 1 枚ぶん取り置く。1 人 1 日 20 枚まで(日本時間の 0 時に戻る)。
 * 入力の確認で断る送信で 1 枚減らないよう、本文を確かめてから呼ぶ。
 * cost は 1 枚の解析で AI を呼ぶ回数。アプリ全体の上限(GLOBAL_AI_*)からは cost を引き、1 人の枚数は 1 枚と数える。
 */
export async function reserveHunterAnalysis(
  userId: string,
  cost: number,
  { demo = false }: { demo?: boolean } = {},
): Promise<RateLimitResult> {
  const { date, reset } = jstDailyWindow(Date.now())
  const photos = unitLimit(process.env.HUNTER_ANALYZE_DAILY_RATE_LIMIT ?? HUNTER_ANALYZE_USER_DAILY)
  return checkSharedBudget('ai', cost, {
    key: rateLimitPrefix(`paid:daily:hunter-analyze:${date}:${userId}`),
    limit: photos * (demo ? HUNTER_ANALYZE_DEMO_PEOPLE : 1) * cost, reset, label: 'user',
  })
}

/** personal は 1 人の 1 日の枠。全体の枠と一緒に確かめてから、まとめて引く。 */
async function checkSharedBudget(kind: string, cost = 1, personal?: Window): Promise<RateLimitResult> {
  const shared = sharedWindows(kind, Date.now())
  const windows = personal ? [personal, ...shared].sort((a, b) => a.reset - b.reset) : shared
  if (!windows.length) return { success: true }
  const blocked = windows.filter(w => w.limit < cost)
  if (blocked.length) return { success: false, reset: Math.max(...blocked.map(w => w.reset)) }
  if (!isConfigured()) return fallbackResult('missing_configuration', undefined, true)
  const loaded = await getModules()
  if (!loaded.modules) return fallbackResult('module_import_failed', loaded.error, true)
  try {
    const redis = new loaded.modules.Redis(redisOptions())
    const [allowed, index, warning] = await redis.eval<string[], [number, number, number?]>(
      BUDGET_SCRIPT, windows.map(w => w.key),
      [String(cost), ...windows.flatMap(w => [String(w.limit), String(w.reset)])],
    )
    const label = warning && await labelsReached(redis, windows, cost, warning)
    if (label && label !== 'user') console.warn('[budget] 80% reached', { kind, label })
    if (Number(allowed) === 1) return { success: true }
    const full = windows[index - 1] ?? windows[0]
    return { success: false, reset: full.reset, ...(full === personal && { daily: true }) }
  } catch (error) {
    return upstashFailure(`paid:daily:${kind}`, error, true)
  }
}

/**
 * この 1 回で 80% に届いた枠の名前。数える文が返すのは 1 つ(first)だけなので、届いた枠があったときだけ、いまの数を読み直す。
 * 記録のためだけなので、読めなければ、分かっている 1 つを返す。
 */
async function labelsReached(redis: InstanceType<UpstashModules['Redis']>, windows: Window[], cost: number, first: number): Promise<string> {
  let totals: (number | null)[] = []
  try {
    totals = await redis.mget<(number | null)[]>(...windows.map(w => w.key))
  } catch {
    // 上限の働きには影響しない
  }
  return windows
    .filter((w, i) => i === first - 1 || (Number(totals[i]) >= w.limit * 0.8 && Number(totals[i]) - cost < w.limit * 0.8))
    .map(w => w.label).join()
}

function jstDailyWindow(now: number): { date: string; reset: number } {
  const shifted = new Date(now + JST_OFFSET_MS)
  const year = shifted.getUTCFullYear()
  const month = shifted.getUTCMonth()
  const day = shifted.getUTCDate()
  return {
    date: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    reset: Date.UTC(year, month, day + 1) - JST_OFFSET_MS,
  }
}

/** 1 人が 1 日に作れる画像の枚数。写真 1 枚の「AIで きけんを みつける」は最大 5 枚、一括生成は 15 枚。 */
const IMAGE_GENERATION_DAILY = 40

/**
 * 画像を 1 枚作る枠を取り置く。どの画面で作っても合わせて、1 人 1 日 40 枚まで(日本時間の 0 時に戻る)。
 * AI を呼ぶ直前に呼ぶ(必要な項目が足りない送信や、作ってある画像を見せるだけのときは減らさない)。
 */
export async function reserveImageGeneration(userId: string): Promise<RateLimitResult> {
  const { date, reset } = jstDailyWindow(Date.now())
  return checkSharedBudget('image-generation', 1, {
    key: rateLimitPrefix(`paid:daily:image-generation:${date}:${userId}`),
    limit: boundedPositiveInteger(process.env.IMAGE_GENERATION_DAILY_RATE_LIMIT, IMAGE_GENERATION_DAILY, 200),
    reset, label: 'user',
  })
}

/**
 * 外部課金API向けのユーザー単位制限。
 * 分次は provider-call units の sliding window、日次は JST 暦日で共有する。
 */
export async function checkPaidApiRateLimit(
  kind: PaidApiKind,
  userId: string,
  cost = 1,
): Promise<RateLimitResult> {
  if (!Number.isSafeInteger(cost) || cost < 1) {
    throw new RangeError('Rate limit cost must be a positive safe integer')
  }
  const blocked = localBudgetRejection(kind, cost)
  if (blocked) return blocked
  if (!isConfigured()) return fallbackResult('missing_configuration', undefined, true)

  const policy = PAID_API_POLICY[kind]
  const dailyLimit = boundedPositiveInteger(
    process.env[policy.dailyEnv],
    policy.daily,
    policy.daily,
  )
  if (cost > dailyLimit) return { success: false, reset: jstDailyWindow(Date.now()).reset }

  const minute = await checkLimit(
    `paid:minute:${kind}`,
    userId,
    policy.perMinute,
    60,
    { cost, requireBackend: true },
  )
  if (!minute.success) return minute

  // Resolve the day after the asynchronous minute check (which can cross midnight).
  const { date, reset: dailyReset } = jstDailyWindow(Date.now())

  return checkSharedBudget(kind, cost, {
    key: rateLimitPrefix(`paid:daily:${kind}:${date}:${userId}`),
    limit: dailyLimit, reset: dailyReset, label: 'user',
  })
}

function boundedPositiveInteger(
  raw: string | undefined,
  fallback: number,
  maximum: number,
): number {
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < 1) return fallback
  return Math.min(parsed, maximum)
}

/** 報告は 1 人 1 日 50 件まで作れる(D1 の report_create_quota)。どの報告も 1 回は解析できる数にする。 */
const REPORT_ANALYSIS_DAILY = 50

/** 報告写真の AI 解析: 1 人 1 分 10 回。報告と写真を読み込む前に確かめる。1 日の枠は reserveReportAnalysis で引く。 */
export async function checkReportAnalysisRateLimit(userId: string): Promise<RateLimitResult> {
  return localBudgetRejection('ai') ?? checkLimit('gemini', `vlm-analyze:${userId}`, 10, 60, { requireBackend: true })
}

/**
 * 報告写真を AI に読ませる枠を 1 回ぶん取り置く。写真の分析と、もしも画像の文づくり(simulation)は別々に、
 * それぞれ 1 人 1 日 50 回まで(日本時間の 0 時に戻る)。
 * AI に送る写真がそろってから呼ぶ(報告や写真が無くて断る送信では減らさない)。
 * 報告の審査も使う 'ai' の 1 日の枠とは分ける(解析を使った人が、報告を出せなくならないように)。
 */
export async function reserveReportAnalysis(
  userId: string,
  purpose: 'analysis' | 'simulation' = 'analysis',
): Promise<RateLimitResult> {
  const { date, reset } = jstDailyWindow(Date.now())
  return checkSharedBudget('ai', 1, {
    key: rateLimitPrefix(`paid:daily:report-${purpose}:${date}:${userId}`),
    limit: boundedPositiveInteger(process.env.REPORT_ANALYSIS_DAILY_RATE_LIMIT, REPORT_ANALYSIS_DAILY, REPORT_ANALYSIS_DAILY),
    reset, label: 'user',
  })
}

/** 高コスト画像生成: 一括生成（最大14件）を完走できる既定20リクエスト/5分 */
export async function checkImageGenerationRateLimit(
  identifier: string,
): Promise<RateLimitResult> {
  const blocked = localBudgetRejection('image-generation')
  if (blocked) return blocked
  const requests = boundedPositiveInteger(
    process.env.IMAGE_GENERATION_RATE_LIMIT_REQUESTS,
    20,
    100,
  )
  const windowSeconds = boundedPositiveInteger(
    process.env.IMAGE_GENERATION_RATE_LIMIT_WINDOW_SECONDS,
    300,
    3_600,
  )
  // 1 日の枚数と全体の枠は、AI を呼ぶ直前に reserveImageGeneration で引く
  return checkLimit('image-generation', identifier, requests, windowSeconds, { requireBackend: true })
}

/** レート制限超過時の標準レスポンス。message は、相手に合わせた文にしたいときだけ渡す。 */
export function rateLimitedResponse(
  reset?: number,
  message = 'リクエストが多すぎます。しばらく後にお試しください。',
): NextResponse {
  const retryAfter = reset ? Math.max(1, Math.ceil((reset - Date.now()) / 1000)) : 60
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: { 'Retry-After': String(retryAfter) },
    }
  )
}
