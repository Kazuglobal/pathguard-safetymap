"use client"

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react"
import type { DangerReport } from "@/lib/types"
import { useToast } from "@/components/ui/use-toast"
import { PUBLIC_DANGER_REPORT_STATUSES } from "@/lib/danger-report-status"
import { isAbortLikeError, isTransientFetchError, sleep } from "@/lib/map/map-fetch-utils"
import type { ReportsLoadState } from "@/lib/map/empty-area-notice"
import { NATIONWIDE } from "@/lib/user-region"
import { DANGER_LEVEL_MAX } from "@/lib/report-generation/danger-level-presentation"

/** 地図の現在の表示範囲。bbox絞り込みに使う（lng/lat の緯度経度） */
export interface DangerReportBounds {
  minLng: number
  minLat: number
  maxLng: number
  maxLat: number
}

interface DangerReportFilterOptions {
  dangerType: string
  dangerLevel: string
  dateRange: string
  showPending: boolean
  /** 都道府県での絞り込み。未指定または NATIONWIDE("全国") なら絞り込まない */
  prefecture?: string
  /** 地図の表示範囲での絞り込み。未指定なら絞り込まない（全件取得） */
  bounds?: DangerReportBounds | null
}

import type { OverviewCell } from '@/lib/db/repos/report-overview'

interface UseDangerReportsParams {
  overview?: boolean
  supabase: any
  filterOptions: DangerReportFilterOptions
  toast: ReturnType<typeof useToast>["toast"]
  setIsLoading: Dispatch<SetStateAction<boolean>>
  enabled?: boolean
}

/**
 * 地域・表示範囲・タイプ・危険度・期間のフィルタをクエリに適用する。
 * 公開レポートと自分の審査中レポートの両方に同じ条件を使う
 * (pending側にだけ適用し忘れると、絞り込み中も審査中リストに全件出続ける)。
 */
function reportQuery(filterOptions: DangerReportFilterOptions, overview: boolean): string {
  const params = new URLSearchParams({ limit: "2000" })
  const b = filterOptions.bounds
  if (overview && b && Math.max(b.maxLng - b.minLng, b.maxLat - b.minLat) >= 1) params.set('overview', '1')
  PUBLIC_DANGER_REPORT_STATUSES.forEach((status) => params.append("status", status))
  if (filterOptions.showPending) params.append("status", "pending")
  if (filterOptions.prefecture && filterOptions.prefecture !== NATIONWIDE) {
    params.set("prefecture", filterOptions.prefecture)
  }
  if (filterOptions.bounds) {
    params.set("minLng", String(filterOptions.bounds.minLng))
    params.set("minLat", String(filterOptions.bounds.minLat))
    params.set("maxLng", String(filterOptions.bounds.maxLng))
    params.set("maxLat", String(filterOptions.bounds.maxLat))
  }
  if (filterOptions.dangerType !== "all") params.set("dangerType", filterOptions.dangerType)
  if (filterOptions.dangerLevel !== "all") {
    const level = Number.parseInt(filterOptions.dangerLevel, 10)
    params.set(level >= DANGER_LEVEL_MAX ? "minimumDangerLevel" : "dangerLevel", String(level))
  }
  if (filterOptions.dateRange !== "all") {
    const now = new Date()
    const startDate = new Date(now)
    if (filterOptions.dateRange === "week") startDate.setDate(now.getDate() - 7)
    else if (filterOptions.dateRange === "month") startDate.setMonth(now.getMonth() - 1)
    else if (filterOptions.dateRange === "year") startDate.setFullYear(now.getFullYear() - 1)
    params.set("createdAfter", startDate.toISOString())
  }
  return `/api/reports?${params}`
}

/**
 * bounds（地図の表示範囲）以外の絞り込み条件をまとめた識別子。
 * 「地図を動かしただけ」と「ユーザーが明示的に絞り込みを変えた」を区別するために使う。
 * bounds 以外はすべてユーザーが選ぶ条件なので、項目が増えても自動で対象になるよう除外側で書く
 * （列挙側で書くと、追加した項目の変更だけ無反応になる不具合が静かに戻ってくる）。
 */
function contentFilterSignature({ bounds: _bounds, ...contentFilters }: DangerReportFilterOptions) {
  return JSON.stringify(contentFilters)
}

/**
 * 危険レポート（公開済み＋ログインユーザー自身の pending）の取得と保持を担うフック。
 * フィルタ変更時の再取得、リクエストの世代管理・abort、過渡的エラーのリトライを含む。
 * map-container.tsx からロジックを変えずに抽出。
 */
export function useDangerReports({
  supabase,
  filterOptions,
  toast,
  setIsLoading,
  enabled = true,
  overview = false,
}: UseDangerReportsParams) {
  const [cells, setCells] = useState<OverviewCell[]>([])
  const [dangerReports, setDangerReports] = useState<DangerReport[]>([])
  // 審査中の報告を保持する状態
  const [pendingReports, setPendingReports] = useState<DangerReport[]>([])
  const reportsFetchAbortRef = useRef<AbortController | null>(null)
  const reportsFetchRequestIdRef = useRef(0)
  // 全画面の「地図を読み込み中」オーバーレイを出してよいのは、まだ一度もレポートを
  // 出せていない間だけ。地図のパン/ズーム(bbox変更)でも再取得が走るため、毎回
  // setIsLoading するとスクロールのたびに地図がオーバーレイで覆われてしまう。
  const hasLoadedReportsOnceRef = useRef(false)
  const contentFilterSignatureRef = useRef<string | null>(null)
  // 絞り込み条件の変更による再取得中フラグ。ユーザーが操作した一覧側だけで進行を伝え、
  // 地図は覆わない（地図を覆っていいのは初回取得だけ）。
  const [isFilterRefreshing, setIsFilterRefreshing] = useState(false)
  // 最後の取得が成功したか・失敗したか(地図の「まだ報告がありません」を、取れなかったときに出さないため)。
  // 地図を動かした取り直しの間は前の結果のまま(読み込み中にはしない)
  const [reportsLoadState, setReportsLoadState] = useState<ReportsLoadState>("idle")

  useEffect(() => {
    if (!supabase || !enabled) return // Ensure supabase is initialized and caller is ready

    const requestId = reportsFetchRequestIdRef.current + 1
    reportsFetchRequestIdRef.current = requestId

    reportsFetchAbortRef.current?.abort()
    const abortController = new AbortController()
    reportsFetchAbortRef.current = abortController

    const isInitialFetch = !hasLoadedReportsOnceRef.current
    const signature = contentFilterSignature(filterOptions)
    // 初回は「変更なし」扱い。2回目以降で bounds 以外が変わったときだけ一覧に進行表示を出す
    const contentFiltersChanged =
      contentFilterSignatureRef.current !== null && contentFilterSignatureRef.current !== signature
    contentFilterSignatureRef.current = signature

    const fetchDangerReports = async () => {
      if (isInitialFetch) setIsLoading(true)
      else if (contentFiltersChanged) setIsFilterRefreshing(true)
      try {
        const retryDelaysMs = [0, 250, 800]

        for (let attempt = 0; attempt < retryDelaysMs.length; attempt += 1) {
          if (attempt > 0) {
            await sleep(retryDelaysMs[attempt])
          }

          try {
            const response = await fetch(reportQuery(filterOptions, overview), {
              signal: abortController.signal,
              credentials: "same-origin",
            })
            if (!response.ok) throw new Error(`danger_reports request failed (${response.status})`)
            const payload = await response.json() as { reports?: DangerReport[]; cells?: OverviewCell[] }
            const rows = payload.reports ?? []
            if (abortController.signal.aborted || requestId !== reportsFetchRequestIdRef.current) return
            setCells(payload.cells ?? [])
            setDangerReports(rows.filter((report) => report.status !== "pending"))
            const userPendingReports = filterOptions.showPending
              ? rows.filter((report) => report.status === "pending")
              : []

            if (abortController.signal.aborted || requestId !== reportsFetchRequestIdRef.current) return
            setPendingReports(userPendingReports)
            // ここに到達するのは実データを反映できたときだけ（abort・エラーは手前で return / throw する）。
            // 失敗した取得を「読み込み済み」にすると、一度もマーカーを出せていないのに
            // 以後の取得が無言になり、空の地図のまま何も知らせなくなる
            hasLoadedReportsOnceRef.current = true
            setReportsLoadState("loaded")
            return
          } catch (attemptError: any) {
            if (abortController.signal.aborted || requestId !== reportsFetchRequestIdRef.current) return

            const canRetry = isTransientFetchError(attemptError) && attempt < retryDelaysMs.length - 1
            if (canRetry) {
              console.warn(`[danger_reports] transient fetch error (attempt ${attempt + 1}), retrying...`, attemptError)
              continue
            }

            throw attemptError
          }
        }
      } catch (error: any) {
        if (abortController.signal.aborted || requestId !== reportsFetchRequestIdRef.current || isAbortLikeError(error)) {
          return
        }
        console.error("Error fetching reports object:", error) // オブジェクト全体
        console.error("Error fetching reports message:", error?.message) // メッセージ
        console.error("Error fetching reports stack:", error?.stack) // スタックトレース
        console.error("Error fetching reports stringified:", JSON.stringify(error)) // JSON文字列化

        toast({ title: "データ取得エラー", description: `危険箇所データの取得エラー: ${error?.message || '詳細不明'}`, variant: "destructive" }) // messageがない場合も考慮
        setReportsLoadState("error")
        // 地図を動かしただけの更新に失敗したときに表示中のマーカー・一覧まで消すと、
        // 「地図を動かしたら危険箇所が消えた」ように見えるので、そのときは表示を保つ。
        // 逆に絞り込み変更の失敗で古い一覧を残すと、選んだ条件と矛盾した一覧が残ってしまう
        if (isInitialFetch || contentFiltersChanged) {
          setDangerReports([])
          setPendingReports([])
        }
      } finally {
        // 後発のリクエストに追い越された場合は、そちらが後始末をするので何もしない
        if (requestId !== reportsFetchRequestIdRef.current) return
        if (isInitialFetch) setIsLoading(false)
        else setIsFilterRefreshing(false)
      }
    }

    fetchDangerReports()
    return () => {
      abortController.abort()
    }
  }, [supabase, filterOptions, toast, setIsLoading, enabled, overview])

  return { cells, dangerReports, pendingReports, setDangerReports, setPendingReports, isFilterRefreshing, reportsLoadState }
}
