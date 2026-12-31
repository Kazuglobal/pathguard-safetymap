"use client"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react"
import mapboxgl from "mapbox-gl"
import { useSearchParams } from "next/navigation"
import type { DangerReport } from "@/lib/types"
import type { DangerReportSubmitPayload } from "@/components/danger-report/danger-report-form"
import type { SuspiciousAlertFormPayload } from "@/components/danger-report/suspicious-alert-form"
import type { useToast } from "@/components/ui/use-toast"
import type { UnsavedImages } from "@/hooks/use-danger-report-submit"
import { isValidCoordinates } from "@/lib/coordinates"
import {
  SUSPICIOUS_DANGER_TYPE,
  DEFAULT_ALERT_RADIUS_M,
  resolveAlertRadius,
  getAlertFitBounds,
} from "@/lib/suspicious-alert"
import { resolveSuspiciousModerationOutcome } from "@/lib/suspicious-moderation-response"

type LocationSelectionSource = "manual" | "gps" | null

interface UseSuspiciousAlertParams {
  mapRef: MutableRefObject<mapboxgl.Map | null>
  selectedLocation: [number, number] | null
  setSelectedLocation: Dispatch<SetStateAction<[number, number] | null>>
  setLocationSelectionSource: Dispatch<SetStateAction<LocationSelectionSource>>
  dangerReports: DangerReport[]
  pendingReports: DangerReport[]
  setDangerReports: Dispatch<SetStateAction<DangerReport[]>>
  setPendingReports: Dispatch<SetStateAction<DangerReport[]>>
  /** 既存の危険レポート送信フロー（useDangerReportSubmit の戻り値） */
  submitDangerReport: (
    reportData: DangerReportSubmitPayload & { imageFile?: File | null },
    options?: { suppressPreview?: boolean; suppressSuccessToast?: boolean },
  ) => Promise<{ reportId: string; imageUrl: string | null; unsavedImages: UnsavedImages | null }>
  toast: ReturnType<typeof useToast>["toast"]
}

/** 報告メニュー(中央ボタンのシート)から地図へ来たことを示すクエリ。 */
const SUSPICIOUS_ALERT_QUERY_KEY = "suspiciousAlert"

/**
 * いまの URL から ?suspiciousAlert だけを取り除く(ほかのクエリと #hash は残す)。
 *
 * 残したままだと、地図を開いたまま同じ URL(/map?suspiciousAlert=1)へもう一度 push しても
 * useSearchParams の値が変わらず、二度目からフォームが開かない。
 * Next.js は history.replaceState を拾って useSearchParams を更新する。第1引数は必ず null にする
 * (いまの history.state をそのまま渡すと Next.js 内部の呼び出しとみなされ、ルーター側の URL が古いまま残る)。
 */
function removeSuspiciousAlertQueryFromUrl() {
  if (typeof window === "undefined") return
  const url = new URL(window.location.href)
  if (!url.searchParams.has(SUSPICIOUS_ALERT_QUERY_KEY)) return
  url.searchParams.delete(SUSPICIOUS_ALERT_QUERY_KEY)
  try {
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`)
  } catch (error) {
    // URL の後片づけに失敗しても、フォームはもう開いているので地図の操作は続けられる
    console.error("URL から ?suspiciousAlert を消せませんでした", error)
  }
}

/**
 * 不審者アラートの地図フロー一式（表示トグル・?suspiciousAlert=1 での起動・
 * 入力中ドラフトの円/ピン表示・送信とAI一次審査反映）。
 * map-container.tsx から挙動をそのまま抽出。
 */
export function useSuspiciousAlert({
  mapRef,
  selectedLocation,
  setSelectedLocation,
  setLocationSelectionSource,
  dangerReports,
  pendingReports,
  setDangerReports,
  setPendingReports,
  submitDangerReport,
  toast,
}: UseSuspiciousAlertParams) {
  const [isSuspiciousAlertOpen, setIsSuspiciousAlertOpen] = useState(false)
  // 「表示」パネルの不審者情報トグル（3D/AR/事故ヒートマップ/ハザードと同様）
  const [isSuspiciousVisible, setIsSuspiciousVisible] = useState(false)
  const [alertDraftRadius, setAlertDraftRadius] = useState<number>(DEFAULT_ALERT_RADIUS_M)
  const [alertFocusedId, setAlertFocusedId] = useState<string | null>(null)
  const [isSuspiciousSubmitting, setIsSuspiciousSubmitting] = useState(false)
  const suspiciousMarkerRef = useRef<mapboxgl.Marker | null>(null)
  const suspiciousAlertSearchParams = useSearchParams()

  // 報告メニューから ?suspiciousAlert=1 で来たら専用フォームを開き、合図は URL から消す
  // (残すと、地図にいるまま同じ URL へもう一度来てもフォームが開かない)
  useEffect(() => {
    if (!suspiciousAlertSearchParams) return
    if (suspiciousAlertSearchParams.get(SUSPICIOUS_ALERT_QUERY_KEY) === "1") {
      setIsSuspiciousAlertOpen(true)
      removeSuspiciousAlertQueryFromUrl()
    }
  }, [suspiciousAlertSearchParams])

  // 表示する不審者アラート（承認済み＋自分のpending）に、入力中ドラフトを加える
  const suspiciousAlertReports = useMemo(() => {
    const base = [...dangerReports, ...pendingReports].filter(
      (r) => r.danger_type === SUSPICIOUS_DANGER_TYPE,
    )
    if (
      isSuspiciousAlertOpen &&
      selectedLocation &&
      isValidCoordinates(selectedLocation[1], selectedLocation[0])
    ) {
      base.push({
        id: "__suspicious_draft__",
        danger_type: SUSPICIOUS_DANGER_TYPE,
        danger_level: 4,
        latitude: selectedLocation[1],
        longitude: selectedLocation[0],
        alert_radius_m: alertDraftRadius,
      } as DangerReport)
    }
    return base
  }, [dangerReports, pendingReports, isSuspiciousAlertOpen, selectedLocation, alertDraftRadius])

  // 入力中: 中心に大きいパルスマーカーを置き、円全体が収まるよう自動フィットする
  useEffect(() => {
    const m = mapRef.current
    if (!m) return
    if (suspiciousMarkerRef.current) {
      suspiciousMarkerRef.current.remove()
      suspiciousMarkerRef.current = null
    }
    if (
      !isSuspiciousAlertOpen ||
      !selectedLocation ||
      !isValidCoordinates(selectedLocation[1], selectedLocation[0])
    ) {
      setAlertFocusedId(null)
      return
    }
    const el = document.createElement("div")
    el.className = "suspicious-alert-marker"
    suspiciousMarkerRef.current = new mapboxgl.Marker(el).setLngLat(selectedLocation).addTo(m)
    setAlertFocusedId("__suspicious_draft__")
    const bounds = getAlertFitBounds(selectedLocation, alertDraftRadius)
    if (bounds) {
      try {
        m.fitBounds(bounds as any, { padding: 80, duration: 600, maxZoom: 17 })
      } catch (e) {
        console.error("fitBounds for suspicious alert failed", e)
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuspiciousAlertOpen, selectedLocation, alertDraftRadius])

  const clearSuspiciousDraftMarker = useCallback(() => {
    if (suspiciousMarkerRef.current) {
      suspiciousMarkerRef.current.remove()
      suspiciousMarkerRef.current = null
    }
  }, [])

  // 不審者アラートの送信: 既存の挿入/画像パイプラインを再利用し、AI一次審査で公開可否を決める
  const handleSuspiciousAlertSubmit = async (payload: SuspiciousAlertFormPayload) => {
    if (!selectedLocation) {
      toast({ title: "場所を選んでください", description: "住所検索・現在地・地図タップで地点を指定できます。", variant: "destructive" })
      return
    }
    setIsSuspiciousSubmitting(true)
    try {
      const radius = resolveAlertRadius(payload.radiusM)
      const memo = payload.memo?.trim() ?? ""
      const reportPayload: DangerReportSubmitPayload = {
        title: memo ? memo.slice(0, 40) : "不審者情報",
        description: memo || null,
        danger_type: SUSPICIOUS_DANGER_TYPE,
        danger_level: 4,
        alert_radius_m: radius,
        status: "pending",
        ai_moderation_status: "pending",
        originalImageFile: payload.originalImageFile ?? null,
      }

      const { reportId, unsavedImages } = await submitDangerReport(reportPayload, {
        suppressPreview: true,
        suppressSuccessToast: true,
      })
      // 知らせは 1 件しか残らないので、写真を保存できなかったことは、最後の知らせに書き足す
      const photoNote = unsavedImages ? "写真は保存できませんでした。" : ""

      // アラートはもう届いている。ここでつながらなくても、自動審査の失敗と同じに扱う
      // (フォームを開いたままにすると、同じアラートをもう一度送れてしまう)
      const moderationResponse = await fetch("/api/suspicious-alert/moderate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId }),
      }).catch(() => Response.error())

      type ModerationResponseBody = {
        mode?: "off" | "shadow" | "live"
        skipped?: boolean
        verdict?: { status?: string; reason?: string; score?: number }
        report?: DangerReport
        error?: string
      }
      const moderationBody = (await moderationResponse.json().catch(() => ({}))) as ModerationResponseBody
      const moderationOutcome = resolveSuspiciousModerationOutcome(
        moderationResponse.ok,
        moderationBody,
      )

      if (moderationOutcome === "failed") {
        console.error("AI一次審査に失敗しました:", moderationBody.error ?? moderationResponse.statusText)
        toast({
          title: "アラートを受け付けました",
          description: `${photoNote}自動審査に失敗したため、内容確認のうえ公開されます（あなたの地図には表示中）。`,
        })
      } else if (moderationOutcome === "published" && moderationBody.report) {
        setPendingReports((prev) => prev.filter((r) => r.id !== reportId))
        setDangerReports((prev) => [
          moderationBody.report as DangerReport,
          ...prev.filter((r) => r.id !== reportId),
        ])
        toast({
          title: "アラートを地図に公開しました",
          description: `${photoNote}危険エリアを全員の地図に表示しています。`,
        })
      } else {
        if (moderationBody.mode === "live" && moderationBody.report) {
          setPendingReports((prev) =>
            prev.map((r) => (r.id === reportId ? { ...r, ...(moderationBody.report as DangerReport) } : r)),
          )
        }
        toast({
          title: "アラートを受け付けました",
          description: `${photoNote}現在確認中です。公開後に全員の地図へ反映されます（あなたの地図には表示中）。`,
        })
      }

      // 円全体が見えるようにフィットしてフォームを閉じる
      const bounds = getAlertFitBounds(selectedLocation, radius)
      if (bounds && mapRef.current) {
        try {
          mapRef.current.fitBounds(bounds as any, { padding: 80, maxZoom: 17 })
        } catch (e) {
          console.error("fitBounds after submit failed", e)
        }
      }
      setIsSuspiciousAlertOpen(false)
      setIsSuspiciousVisible(true) // 投稿直後は自分のアラートを地図に表示したままにする
      setAlertFocusedId(reportId ?? null)
      setSelectedLocation(null)
      setLocationSelectionSource(null)
      clearSuspiciousDraftMarker()
    } catch (error) {
      console.error("不審者アラートの送信に失敗しました:", error)
      // submitDangerReport 側でエラートーストは表示済み
    } finally {
      setIsSuspiciousSubmitting(false)
    }
  }

  return {
    isSuspiciousAlertOpen,
    setIsSuspiciousAlertOpen,
    isSuspiciousVisible,
    setIsSuspiciousVisible,
    setAlertDraftRadius,
    alertFocusedId,
    setAlertFocusedId,
    isSuspiciousSubmitting,
    suspiciousAlertReports,
    clearSuspiciousDraftMarker,
    handleSuspiciousAlertSubmit,
  }
}
