"use client"

import type React from "react"

import { useState, useRef, useEffect } from "react"
import NextImage from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  X,
  Upload,
  Loader2,
  Camera,
  ImageIcon,
  Sparkles,
  MapPin,
  ArrowLeft,
  ArrowRight,
  Send,
  Check,
} from "lucide-react"
import { useToast } from "@/components/ui/use-toast"
import ImagePreviewDialog from "./image-preview-dialog"
import type { DangerReport, LocationSelectionSource } from "@/lib/types"
import { compressImage, fileToBase64 } from "@/lib/image-utils"
import { useMaskedPhotoPicker } from "@/components/media/use-masked-photo-picker"
import { urlOrDataUrlToBlob } from "@/lib/data-url-utils"
import { tankenTokens } from "@/lib/design/tanken"
import { REPORT_ENTRY_LABEL, REPORT_PRIVACY_BEFORE_ENTRY } from "@/lib/report-entry"
import {
  TankenButton,
  PaperCard,
  WizardTrail,
  StepSlider,
  DangerTypePicker,
  DangerLevelPicker,
  StepHeading,
  DANGER_TYPES,
} from "./wizard/ui"
import { motion, useReducedMotion } from "framer-motion"
import {
  allPrompts,
  getPromptById,
  type TargetAudience,
  ACCIDENT_SITUATION_PROMPT,
  type DefaultSituation,
} from "@/lib/disaster-scenario-prompts"
import { FALLBACK_VIZ_PROMPT } from "@/lib/disaster-image-prompt-fallbacks"
import { buildRegionConstraints } from "@/lib/danger-report/region-constraints"
import { useVlmAnalysis } from "@/hooks/use-vlm-analysis"
import { VlmAnalysisPanel } from "./vlm-analysis-panel"
import { SimulationQuickSummary } from "./simulation-quick-summary"
import { useAccidentStats } from "@/hooks/use-accident-stats"
import AccidentStatsPanel, { AccidentStatsLoading } from "./accident-stats-panel"
import {
  SimulationGenerationPanel,
  type BatchSimulationImage,
} from "./simulation-generation-panel"
import { enrichReportWithAccidents } from "@/lib/traffic-accident-data"
import { PRODUCT_FACTS } from "@/lib/product-facts"
import { handleError } from "@/lib/error-handler"
import {
  appendImageGenerationContext,
  buildSystemASimulationJobs,
  settleSystemASimulationBatch,
} from "@/lib/system-a-simulation"
import {
  extractPreSubmitSimulationQuickSummary,
  extractSimulationQuickSummary,
  selectSimulationQuickSummaryImage,
} from "@/lib/vlm-analysis"

interface DangerReportFormProps {
  onSubmit: (data: DangerReportSubmitPayload) => Promise<{ reportId: string; imageUrl: string | null }>
  onCancel: () => void
  selectedLocation: [number, number] | null
  locationSource?: LocationSelectionSource
  selectedRouteId?: string | null
  selectedRouteName?: string | null
  isMobileFullscreen?: boolean
  withoutMap?: boolean
}

export type DangerReportSubmitPayload = Partial<DangerReport> & {
  originalImageFile?: File | null
  processedImageFiles?: File[]
  route_context_id?: string | null
  route_context_name?: string | null
}

type HazardBBox = {
  x?: number
  y?: number
  width?: number
  height?: number
}

type HazardItem = {
  type?: string
  confidence?: number
  bbox?: HazardBBox
}

type RiskAnalysisItem = {
  category: string
  risk: string
  measure: string
}

type GeneratedPromptsState = {
  vizPrompt?: string
  simulationPrompts?: { earthquake: string; typhoon: string; flood: string | null; fire: string }
  riskObservationTable?: string
}

const C = tankenTokens.color

/** ウィザードの あしあと */
const WIZARD_STEPS = ["きけん", "しゃしん", "おくる"] as const

/** 種類ごとの「なまえ」候補(タップで入力) */
const TITLE_SUGGESTIONS: Record<string, string[]> = {
  traffic: ["くるまが おおい みち", "みとおしが わるい こうさてん", "しんごうの ない おうだんほどう"],
  crime: ["くらくて ひとけが ない みち", "こわい こえかけが あった ばしょ", "みまもりが すくない ばしょ"],
  disaster: ["あめで みずが たまる みち", "ふるい ブロックべい", "くずれそうな がけ・かべ"],
  other: ["きになる ばしょ", "あぶないかもしれない ばしょ"],
}

const AUTO_GEN_DEBOUNCE_MS = 350
const REGEN_COOLDOWN_MS = 1500
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
])

const readFileHeader = async (file: File, length: number) => {
  const blob = file.slice(0, length)
  if (typeof blob.arrayBuffer === "function") {
    return new Uint8Array(await blob.arrayBuffer())
  }
  // Blob.arrayBuffer 未実装環境(旧Safari等)向けフォールバック
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
  return new Uint8Array(buffer)
}

const sniffImageMime = (bytes: Uint8Array): string | null => {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg"
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png"
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp"
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return "image/gif"
  }
  return null
}

/** HEIC/HEIF(iPhone の高効率の写真)。多くのブラウザは開けない */
const isHeicHeader = (bytes: Uint8Array) => {
  if (bytes.length < 12) return false
  const box = String.fromCharCode(bytes[4]!, bytes[5]!, bytes[6]!, bytes[7]!)
  const brand = String.fromCharCode(bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!)
  return box === "ftyp" && ["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"].includes(brand)
}

const validateImageFile = async (file: File) => {
  const header = await readFileHeader(file, 12)
  if (isHeicHeader(header)) {
    return {
      ok: false,
      reason: "HEIC 形式の写真は、このブラウザでは開けません。iPhone では写真アプリから選ぶと自動で JPEG になります。パソコンでは JPEG に変換してから選んでください。",
    }
  }
  const sniffed = sniffImageMime(header)
  if (!sniffed || !ALLOWED_IMAGE_MIME_TYPES.has(sniffed)) {
    return {
      ok: false,
      reason: "対応していない画像形式です。JPEG・PNG・WebP の写真を選んでください(GIF は最初のコマだけを使います)。",
    }
  }
  return { ok: true, mime: sniffed }
}

export default function DangerReportForm({
  onSubmit,
  onCancel,
  selectedLocation,
  locationSource = null,
  selectedRouteId = null,
  selectedRouteName = null,
  isMobileFullscreen = false,
  withoutMap = false,
}: DangerReportFormProps) {
  const { toast } = useToast()
  const pathname = usePathname()
  // 写真は端末でぼかしてから使う(ぼかした写真だけを AI の確認・保存に使う。UIUX改装 項目57)
  const { requestMaskedPhoto, photoMaskerDialog } = useMaskedPhotoPicker()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [dangerType, setDangerType] = useState<string | null>(null)
  const [dangerLevel, setDangerLevel] = useState<number | null>(null)
  // ���摜�֘A�̏��
  const [originalImageFile, setOriginalImageFile] = useState<File | null>(null)
  const [originalImagePreview, setOriginalImagePreview] = useState<string | null>(null)
  const originalFileInputRef = useRef<HTMLInputElement>(null)

  // ���H�摜�֘A�̏��
  const [processedImageFiles, setProcessedImageFiles] = useState<File[]>([])
  const [processedImagePreviews, setProcessedImagePreviews] = useState<string[]>([])
  const processedFileInputRef = useRef<HTMLInputElement>(null)

  const [activeImageTab, setActiveImageTab] = useState<string>("original")
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)
  const [previewImage, setPreviewImage] = useState<string | null>(null)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const isGpsLocation = locationSource === "gps"
  const locationKey = selectedLocation ? `${locationSource}:${selectedLocation.join(",")}` : null
  const [confirmedLocation, setConfirmedLocation] = useState<string | null>(null)
  const locationConfirmed = !!locationKey && locationKey === confirmedLocation
  const pinLabel = isGpsLocation ? "GPSの現在地" : locationSource === "center" ? "地図の中央（自動）" : "地図で選んだ場所"
  const missing = [
    !locationConfirmed && "場所",
    !dangerType && "種別",
    !dangerLevel && "危険度",
  ].filter(Boolean)

  const [riskAnalysis, setRiskAnalysis] = useState<RiskAnalysisItem[] | null>(null)
  const [autoGenLoading, setAutoGenLoading] = useState(false)
  const [autoGenError, setAutoGenError] = useState<string | null>(null)
  const lastAutoGenKey = useRef<string | null>(null)
  const [generatedPrompts, setGeneratedPrompts] = useState<GeneratedPromptsState | null>(null)
  const [lastHazards, setLastHazards] = useState<HazardItem[]>([])
  type Situation = DefaultSituation
  const [situation, setSituation] = useState<Situation>('viz')
  const [regenLoading, setRegenLoading] = useState(false)
  const autoGenRunIdRef = useRef(0)
  const lastRegenAtRef = useRef(0)
  const blobUrlRegistryRef = useRef<Set<string>>(new Set())

  // 防災用カスタムプロンプト関連の状態
  const [useCustomPrompt, setUseCustomPrompt] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState<TargetAudience>("children")
  const [selectedPromptId, setSelectedPromptId] = useState<string>("")
  const [showPromptDetails, setShowPromptDetails] = useState(false)
  // 手動解析トリガー（自動解析を無効化し、ボタンクリックで開始）
  const [manualAnalysisTriggered, setManualAnalysisTriggered] = useState(false)

  // ウィザード進行状態(0:きけん 1:しゃしん 2:おくる 3:かんりょう)
  const [step, setStep] = useState(0)
  const [stepDir, setStepDir] = useState<1 | -1>(1)
  const wizardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!confirmedLocation || locationConfirmed || step === 3 || isSubmitting) return
    setConfirmedLocation(null)
    setStepDir(-1)
    setStep(0)
  }, [confirmedLocation, locationConfirmed, step, isSubmitting])

  useEffect(() => {
    wizardRef.current?.scrollIntoView?.({ block: "start", behavior: "instant" })
  }, [step])
  const reduceMotion = useReducedMotion()

  // 一括生成用の状態
  const [batchLoading, setBatchLoading] = useState(false)
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; currentName: string } | null>(null)
  const [batchImages, setBatchImages] = useState<BatchSimulationImage[]>([])
  const [showBatchResults, setShowBatchResults] = useState(false)
  const [photoPickerConfig, setPhotoPickerConfig] = useState<{ open: boolean; target: "original" | "processed" }>({ open: false, target: "original" })

  // VLM Analysis Hook
  const {
    status: vlmStatus,
    result: vlmResult,
    error: vlmError,
    startAnalysis: startVlmAnalysis,
    retry: retryVlmAnalysis,
    reset: resetVlmAnalysis,
  } = useVlmAnalysis()

  // Accident Statistics Hook
  const {
    stats: accidentStats,
    status: accidentStatsStatus,
    fetchStats: fetchAccidentStats,
    reset: resetAccidentStats,
  } = useAccidentStats()

  // Fetch accident stats when location changes
  useEffect(() => {
    resetAccidentStats()
    if (!selectedLocation) return
    fetchAccidentStats({
      latitude: selectedLocation[1],
      longitude: selectedLocation[0],
    })
  }, [selectedLocation?.[0], selectedLocation?.[1], fetchAccidentStats, resetAccidentStats])

  // Store submitted report info for VLM analysis
  const [submittedReportId, setSubmittedReportId] = useState<string | null>(null)
  const [submittedImageUrl, setSubmittedImageUrl] = useState<string | null>(null)

  const registerBlobUrl = (url: string) => {
    if (url.startsWith("blob:")) {
      blobUrlRegistryRef.current.add(url)
    }
  }

  const floodSimulationEnabled = generatedPrompts?.simulationPrompts?.flood !== null
  const accidentSimulationEnabled =
    accidentStatsStatus === "loaded" &&
    Boolean(accidentStats && accidentStats.total_accidents > 0)
  const accidentSimulationDisabledReason = "この地点周辺の事故統計データはありません"
  const floodGateDisabledReason = floodSimulationEnabled
    ? undefined
    : "この地点では浸水シミュレーションを利用できません"

  const revokeBlobUrl = (url: string | null | undefined) => {
    if (!url || !url.startsWith("blob:")) return
    if (blobUrlRegistryRef.current.has(url)) {
      URL.revokeObjectURL(url)
      blobUrlRegistryRef.current.delete(url)
    }
  }

  useEffect(() => {
    return () => {
      blobUrlRegistryRef.current.forEach((url) => URL.revokeObjectURL(url))
      blobUrlRegistryRef.current.clear()
    }
  }, [])
  // 元画像が選択されたら自動で処理 API を呼び出す -> ★★★ 削除またはコメントアウト ★★★
  /*
  useEffect(() => {
   if (!originalImageFile) return
    
    const runAnalysis = async () => {
     try {
     const fd = new FormData()
    fd.append("file", originalImageFile)
    
    const res = await fetch("/api/image/process", { method: "POST", body: fd })
    if (!res.ok) {
    const text = await res.text()
    console.error("[runAnalysis] status=", res.status, "body=", text)
    throw new Error(`画像処理APIエラー (status=${res.status})`)
    }
    
     const data = await res.json()
    setRiskAnalysis(data.analysis?.risks || null)
    if (data.processedUrl) {
       setProcessedImagePreviews(prev => [...prev, data.processedUrl])
       setActiveImageTab("processed")  
    }
    } catch (err) {
    console.error(err)
    toast({
     title: "画像解析エラー",
     description: "画像の自動解析に失敗しました",
     variant: "destructive",
    })
    }
    }
    
    runAnalysis()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalImageFile])
  */

  // カメラアクセスハンドラー - モバイルではcapture属性でカメラを直接起動
  const handleCameraAccess = (inputRef: React.RefObject<HTMLInputElement | null>) => {
    setCameraError(null)

    if (!inputRef.current) return

    // capture属性を設定してカメラを起動
    // モバイルブラウザでは capture="environment" で背面カメラが起動する
    inputRef.current.setAttribute('capture', 'environment')
    inputRef.current.click()
  }

  // 画像選択ハンドラー（元画像）
  const handleOriginalImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    // ファイルサイズチェック (10MB以下)
    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: "エラー",
        description: "画像サイズは10MB以下にしてください。",
        variant: "destructive",
      })
      if (originalFileInputRef.current) {
        originalFileInputRef.current.value = ""
      }
      return
    }

    // 画像タイプチェック（MIMEスプーフィング対策）
    let validation
    try {
      validation = await validateImageFile(file)
    } catch {
      toast({
        title: "エラー",
        description: "画像の検証に失敗しました。別の画像をお試しください。",
        variant: "destructive",
      })
      if (originalFileInputRef.current) {
        originalFileInputRef.current.value = ""
      }
      return
    }
    if (!validation.ok) {
      toast({
        title: "エラー",
        description: validation.reason || "画像ファイルを選択してください。",
        variant: "destructive",
      })
      if (originalFileInputRef.current) {
        originalFileInputRef.current.value = ""
      }
      return
    }

    // 顔は自動で、ナンバーなどは指でぼかしてもらう。やめたら写真は使わない
    const masked = await requestMaskedPhoto(file)
    if (originalFileInputRef.current) {
      originalFileInputRef.current.value = ""
    }
    if (!masked) return

    setOriginalImageFile(masked.file)
    setCameraError(null) // エラーをクリア

    // プレビュー用のURLを作成(ぼかした写真)
    const reader = new FileReader()
    reader.onload = (e) => {
      setOriginalImagePreview(e.target?.result as string)
    }
    reader.readAsDataURL(masked.file)
  }

  // Utilities for auto-generation
  const dataUrlToFile = async (dataUrl: string, filename: string, signal?: AbortSignal): Promise<File> => {
    const blob = await urlOrDataUrlToBlob(dataUrl, signal)
    return new File([blob], filename, { type: blob.type || 'image/png' })
  }

  // Convert a data URL (or any fetchable URL) to a lightweight blob URL for preview.
  // Blob URLs are short reference strings (~60 chars) vs multi-MB base64 data URLs,
  // drastically reducing React state size and re-render cost.
  const dataUrlToBlobUrl = async (dataUrl: string, signal?: AbortSignal): Promise<string> => {
    const blob = await urlOrDataUrlToBlob(dataUrl, signal)
    const url = URL.createObjectURL(blob)
    registerBlobUrl(url)
    return url
  }

  // Convert a data URL to both a File and a blob URL in a single fetch,
  // avoiding redundant memory copies.
  const dataUrlToFileAndBlobUrl = async (
    dataUrl: string,
    filename: string,
    signal?: AbortSignal,
  ): Promise<{ file: File; blobUrl: string }> => {
    const blob = await urlOrDataUrlToBlob(dataUrl, signal)
    const file = new File([blob], filename, { type: blob.type || 'image/png' })
    const blobUrl = URL.createObjectURL(blob)
    registerBlobUrl(blobUrl)
    return { file, blobUrl }
  }

  const fileToBlobUrl = (file: File): string => {
    const blobUrl = URL.createObjectURL(file)
    registerBlobUrl(blobUrl)
    return blobUrl
  }

  const drawOverlayFromHazards = async (imageFile: File, hazards: HazardItem[]): Promise<string> => {
    const imgUrl = URL.createObjectURL(imageFile)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image()
        i.onload = () => resolve(i)
        i.onerror = reject
        i.src = imgUrl
      })
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)

      const colorFor = (t?: string) => {
        const s = (t || '').toLowerCase()
        if (s.includes('冠水') || s.includes('flood')) return 'rgba(37, 99, 235, 0.28)'
        if (s.includes('延焼') || s.includes('fire') || s.includes('炎')) return 'rgba(234, 88, 12, 0.28)'
        if (s.includes('電柱') || s.includes('pole') || s.includes('倒壊') || s.includes('fence')) return 'rgba(220, 38, 38, 0.28)'
        return 'rgba(234, 179, 8, 0.25)'
      }
      const pad = Math.max(8, Math.round(Math.min(canvas.width, canvas.height) * 0.01))
      const fontSize = Math.max(14, Math.round(Math.min(canvas.width, canvas.height) * 0.022))
      ctx.font = `${fontSize}px ui-sans-serif, system-ui, -apple-system, Segoe UI`
      ctx.textBaseline = 'top'
      let idx = 0
      const rows = Math.max(1, Math.ceil(hazards.length / 2))
      for (const h of hazards) {
        const anyH = h
        let x = 0.05, y = 0.05, w = 0.4, hh = 0.25
        if (anyH?.bbox && typeof anyH.bbox === 'object') {
          x = Math.max(0, Math.min(1, Number(anyH.bbox.x ?? 0)))
          y = Math.max(0, Math.min(1, Number(anyH.bbox.y ?? 0)))
          w = Math.max(0.05, Math.min(1, Number(anyH.bbox.width ?? 0.3)))
          hh = Math.max(0.05, Math.min(1, Number(anyH.bbox.height ?? 0.2)))
        } else {
          const col = idx % 2
          const row = Math.floor(idx / 2)
          const cellW = 0.45
          const cellH = 1 / (rows + 1)
          x = 0.05 + col * (cellW + 0.05)
          y = 0.05 + row * (cellH)
          w = cellW
          hh = cellH * 0.8
        }
        idx++
        const rx = Math.round(x * canvas.width)
        const ry = Math.round(y * canvas.height)
        const rw = Math.round(w * canvas.width)
        const rh = Math.round(hh * canvas.height)
        ctx.fillStyle = colorFor(anyH.type)
        ctx.fillRect(rx, ry, rw, rh)
        ctx.strokeStyle = 'rgba(0,0,0,0.4)'
        ctx.lineWidth = Math.max(2, Math.round(Math.min(canvas.width, canvas.height) * 0.004))
        ctx.strokeRect(rx, ry, rw, rh)
        const label = `${anyH.type || '危険'} / ${Math.round((anyH.confidence ?? 0.5) * 100)}%`
        const textW = ctx.measureText(label).width
        const lbPadX = Math.round(fontSize * 0.5)
        const lbPadY = Math.round(fontSize * 0.35)
        const lbW = Math.round(textW + lbPadX * 2)
        const lbH = Math.round(fontSize + lbPadY * 2)
        const lbX = rx + pad
        const lbY = Math.max(pad, ry + pad)
        ctx.fillStyle = 'rgba(0,0,0,0.5)'
        ctx.fillRect(lbX, lbY, lbW, lbH)
        ctx.fillStyle = 'white'
        ctx.fillText(label, lbX + lbPadX, lbY + lbPadY)
      }
      return canvas.toDataURL('image/png')
    } finally {
      URL.revokeObjectURL(imgUrl)
    }
  }

  const simulateVariant = async (imageFile: File, kind: 'flood' | 'fire' | 'typhoon' | 'earthquake'): Promise<string> => {
    const imgUrl = URL.createObjectURL(imageFile)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image()
        i.onload = () => resolve(i)
        i.onerror = reject
        i.src = imgUrl
      })
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')!
      ctx.drawImage(img, 0, 0)

      if (kind === 'flood') {
        const waterH = Math.round(c.height * 0.2)
        const y = c.height - waterH
        const grad = ctx.createLinearGradient(0, y, 0, c.height)
        grad.addColorStop(0, 'rgba(59,130,246,0.25)')
        grad.addColorStop(1, 'rgba(37,99,235,0.45)')
        ctx.fillStyle = grad
        ctx.fillRect(0, y, c.width, waterH)
      } else if (kind === 'fire') {
        const grad = ctx.createRadialGradient(c.width*0.7, c.height*0.7, 10, c.width*0.7, c.height*0.7, c.height*0.7)
        grad.addColorStop(0, 'rgba(234,88,12,0.45)')
        grad.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = grad
        ctx.fillRect(0,0,c.width,c.height)
        // light smoke
        ctx.fillStyle = 'rgba(55,65,81,0.18)'
        for(let i=0;i<6;i++){
          const rx=Math.random()*c.width, ry=Math.random()*c.height
          const rw=80+Math.random()*200, rh=40+Math.random()*120
          ctx.beginPath(); ctx.ellipse(rx,ry,rw,rh,0,0,Math.PI*2); ctx.fill()
        }
      } else if (kind === 'typhoon') {
        // wind streaks
        ctx.strokeStyle='rgba(99,102,241,0.35)'
        ctx.lineWidth = Math.max(2, Math.round(Math.min(c.width,c.height)*0.004))
        for(let y=20;y<c.height;y+=Math.round(c.height/12)){
          ctx.beginPath(); ctx.moveTo(10,y); ctx.quadraticCurveTo(c.width*0.4,y-10,c.width-10,y+5); ctx.stroke()
        }
      } else if (kind === 'earthquake') {
        // cracks
        ctx.strokeStyle='rgba(0,0,0,0.5)'
        ctx.lineWidth = Math.max(2, Math.round(Math.min(c.width,c.height)*0.005))
        const cx=c.width*0.5, cy=c.height*0.7
        for(let i=0;i<6;i++){
          const angle = (Math.PI*2*i)/6
          const len = Math.min(c.width,c.height)*0.35
          ctx.beginPath(); ctx.moveTo(cx,cy); ctx.lineTo(cx+Math.cos(angle)*len, cy+Math.sin(angle)*len); ctx.stroke()
        }
      }
      return c.toDataURL('image/png')
    } finally {
      URL.revokeObjectURL(imgUrl)
    }
  }

  // Generate processed images when user clicks the analysis button (manual trigger)
  useEffect(() => {
    if (!originalImageFile) return
    // 手動トリガーが押されていない場合は実行しない
    if (!manualAnalysisTriggered) return
    const key = `${originalImageFile.name}:${originalImageFile.size}:${originalImageFile.lastModified}`
    if (lastAutoGenKey.current === key) {
      // 同じ画像で既に解析済みの場合はトリガーをリセットしてスキップ
      setManualAnalysisTriggered(false)
      return
    }
    lastAutoGenKey.current = key

    const abortController = new AbortController()
    const runId = ++autoGenRunIdRef.current
    const isActive = () => runId === autoGenRunIdRef.current && !abortController.signal.aborted

    const run = async () => {
      if (!isActive()) return
      setAutoGenError(null)
      setAutoGenLoading(true)
      try {
        // 1) analyze via API (Gemini) to get hazards (and optional bbox)
        const base64 = await fileToBase64(await compressImage(originalImageFile))
        if (!isActive()) return
        const res = await fetch('/api/hazard-game/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ imageBase64: base64 }),
          signal: abortController.signal,
        })
        let hazards: HazardItem[] = []
        if (res.ok) {
          const data = await res.json()
          hazards = Array.isArray(data.hazards) ? data.hazards : []
          if (isActive()) setLastHazards(hazards)
        } else if (isActive()) {
          console.warn('hazard analysis failed, proceeding with heuristics')
        }
        if (!isActive()) return

        // 2) generate prompts (risk observation + viz + simulations)
        let prLocal: {
          vizPrompt?: string
          simulationPrompts?: { earthquake: string; typhoon: string; flood: string | null; fire: string }
          riskObservation?: { tableMarkdown?: string }
        } | null = null
        try {
          const pRes = await fetch('/api/gemini/generate-prompts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify({
              imageBase64: base64,
              ...(selectedLocation
                ? { longitude: selectedLocation[0], latitude: selectedLocation[1] }
                : {}),
            }),
            signal: abortController.signal,
          })
          if (pRes.ok) {
            const pjson = await pRes.json()
            const pr = pjson?.prompts
            if (pr && isActive()) {
              setGeneratedPrompts({
                vizPrompt: pr.vizPrompt,
                simulationPrompts: pr.simulationPrompts,
                riskObservationTable: pr.riskObservation?.tableMarkdown,
              })
              prLocal = pr
            }
          } else if (isActive()) {
            console.warn('generate-prompts failed', await pRes.text())
          }
        } catch (e) {
          if (isActive()) console.warn('generate-prompts error', e)
        }
        if (!isActive()) return

        // 3) visualization overlay (local fallback always available)
        // Convert data URLs to lightweight blob URLs to avoid storing multi-MB
        // base64 strings in React state, which causes UI freezes on re-render.
        const overlayDataUrl = await drawOverlayFromHazards(originalImageFile, hazards)
        if (!isActive()) return
        const overlay = await dataUrlToFileAndBlobUrl(overlayDataUrl, 'overlay.png', abortController.signal)
        if (!isActive()) return

        // 4) simple local simulations. Flood is built only after a positive zone verdict.
        const localSimulationKinds: Array<'flood' | 'fire' | 'typhoon' | 'earthquake'> = [
          'fire',
          'typhoon',
          'earthquake',
        ]
        if (prLocal?.simulationPrompts?.flood !== null) {
          localSimulationKinds.unshift('flood')
        }
        const simDataUrls = await Promise.all(
          localSimulationKinds.map((kind) => simulateVariant(originalImageFile, kind)),
        )
        if (!isActive()) return
        const simResults = await Promise.all(
          simDataUrls.map((url, i) => dataUrlToFileAndBlobUrl(url, `${localSimulationKinds[i]}.png`, abortController.signal))
        )
        // Batch a single state update for all local results (overlay + 4 sims)
        if (isActive()) {
          const localFiles = [overlay.file, ...simResults.map(r => r.file)]
          const localPreviews = [overlay.blobUrl, ...simResults.map(r => r.blobUrl)]
          setProcessedImageFiles(prev => [...prev, ...localFiles])
          setProcessedImagePreviews(prev => [...prev, ...localPreviews])
        }
        if (!isActive()) return
        // Yield to main thread so the UI stays responsive
        await new Promise(r => setTimeout(r, 0))

        // 5) Standard scenario image-to-image generation using generated prompts
        try {
          const compressedForGen = await compressImage(originalImageFile, { targetMaxSize: 1.5 * 1024 * 1024 })
          const fd = new FormData()
          fd.append('image', compressedForGen)
          const baseViz =
            prLocal?.vizPrompt ||
            generatedPrompts?.vizPrompt ||
            FALLBACK_VIZ_PROMPT
          const englishPrompt = `${baseViz}\n${buildRegionConstraints(hazards)}`
          fd.append('prompt', englishPrompt)
          fd.append('generationMode', 'standard')
          appendImageGenerationContext(fd, 'viz', selectedLocation)
          const genRes = await fetch('/api/gemini/generate-image', { method: 'POST', body: fd, signal: abortController.signal })
          if (genRes.ok) {
            const gen = await genRes.json()
            const imgs = Array.isArray(gen.images) ? gen.images : []
            const ok = imgs.slice(0, 2)
            if (ok.length > 0 && isActive()) {
              // Convert API data URLs to blob URLs to keep state lightweight
              const converted = await Promise.all(
                ok.map((im: { dataUrl: string }, i: number) =>
                  dataUrlToFileAndBlobUrl(im.dataUrl, `nanobanana-${i}.png`, abortController.signal)
                )
              )
              if (isActive()) {
                setProcessedImageFiles(prev => [...prev, ...converted.map(c => c.file)])
                setProcessedImagePreviews(prev => [...prev, ...converted.map(c => c.blobUrl)])
              }
            } else if (gen.warning && isActive()) {
              setAutoGenError(gen.warning)
            } else if (isActive()) {
              setAutoGenError('画像生成に失敗しました。')
            }
          } else if (isActive()) {
            const t = await genRes.text()
            console.warn('gemini generate-image failed', genRes.status, t)
            setAutoGenError(`AI画像生成に失敗しました (${genRes.status})`)
          }
        } catch (e) {
          if (isActive()) console.warn('nanobanana generation skipped due to error', e)
        }
        if (!isActive()) return

        // 6) Post-disaster simulation prompts → AI images
        const simsLocal = prLocal?.simulationPrompts || generatedPrompts?.simulationPrompts
        if (simsLocal) {
          try {
            const compressedForSim = await compressImage(originalImageFile, { targetMaxSize: 1.5 * 1024 * 1024 })
            const make = async (prompt: string, suffix: Situation) => {
              const fd = new FormData()
              fd.append('image', compressedForSim)
              fd.append('prompt', prompt)
              fd.append('generationMode', 'standard')
              appendImageGenerationContext(fd, suffix, selectedLocation)
              const r = await fetch('/api/gemini/generate-image', { method: 'POST', body: fd, signal: abortController.signal })
              if (!r.ok) {
                const txt = await r.text()
                throw new Error(`image generation failed: ${r.status} ${r.statusText} - ${txt}`)
              }
              const j = await r.json()
              const im = Array.isArray(j.images) && j.images[0] ? j.images[0] : null
              if (!im) {
                if (j.warning && isActive()) setAutoGenError(j.warning)
                return null
              }
              const f = await dataUrlToFile(im.dataUrl, `nanobanana-${suffix}.png`, abortController.signal)
              return { file: f, url: im.dataUrl }
            }
            const sims = simsLocal
            // Run disaster simulations with limited concurrency (2 at a time)
            // to avoid overwhelming the browser with large concurrent payloads
            const simulationJobs = buildSystemASimulationJobs(sims)
            let failedSimulationCount = 0
            for (let i = 0; i < simulationJobs.length; i += 2) {
              const batch = simulationJobs.slice(i, i + 2).map((job) =>
                make(job.prompt, job.situation),
              )
              const { values, errors } = await settleSystemASimulationBatch(batch)
              failedSimulationCount += errors.length
              for (const error of errors) {
                console.warn('simulation image generation failed', error)
              }
              const convertedBatch: { file: File; blobUrl: string }[] = []
              for (const value of values) {
                if (!value) continue
                try {
                  const blobUrl = await dataUrlToBlobUrl(
                    value.url,
                    abortController.signal,
                  )
                  convertedBatch.push({ file: value.file, blobUrl })
                } catch (error) {
                  failedSimulationCount += 1
                  console.warn('simulation image conversion failed', error)
                }
              }
              if (convertedBatch.length > 0 && isActive()) {
                setProcessedImageFiles(prev => [...prev, ...convertedBatch.map(item => item.file)])
                setProcessedImagePreviews(prev => [...prev, ...convertedBatch.map(item => item.blobUrl)])
              }
              if (!isActive()) break
              // Yield between batches
              await new Promise(resolve => setTimeout(resolve, 0))
            }
            if (failedSimulationCount > 0 && isActive()) {
              setAutoGenError(
                `${failedSimulationCount}件のシミュレーション生成に失敗しました。成功した画像は保持されています。`,
              )
            }
            if (isActive()) setActiveImageTab('processed')
          } catch (e) {
            if (isActive()) {
              console.error('auto-generation failed', e)
              setAutoGenError(handleError(e, '自動生成に失敗しました。時間をおいて再度お試しください。'))
            }
          }
        }
      } catch (error) {
        if (isActive()) {
          console.error('Error in auto-generation:', error)
          setAutoGenError(handleError(error, '自動生成に失敗しました。時間をおいて再度お試しください。'))
        }
      } finally {
        if (isActive()) {
          setAutoGenLoading(false)
          // 実行完了後に戻す。開始直後に戻すと effect cleanup が予約処理を中断する。
          setManualAnalysisTriggered(false)
        }
      }
    }

    const timeoutId = window.setTimeout(() => {
      void run()
    }, AUTO_GEN_DEBOUNCE_MS)

    return () => {
      abortController.abort()
      window.clearTimeout(timeoutId)
      setAutoGenLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalImageFile, manualAnalysisTriggered])

  // On-demand regenerate using selected situation or custom prompt
  const regenerateSituation = async () => {
    if (!originalImageFile) return

    try {
      const now = Date.now()
      if (now - lastRegenAtRef.current < REGEN_COOLDOWN_MS) {
        toast({
          title: "少し待ってください",
          description: "連続生成を抑制しています。数秒後に再試行してください。",
          variant: "destructive",
        })
        return
      }
      lastRegenAtRef.current = now
      setRegenLoading(true)

      let prompt = ''

      // カスタムプロンプトが選択されている場合
      if (useCustomPrompt && selectedPromptId) {
        const customPrompt = getPromptById(selectedPromptId)
        if (customPrompt) {
          prompt = customPrompt.prompt
        } else {
          setAutoGenError('選択されたプロンプトが見つかりません。')
          return
        }
      } else if (situation === 'accident') {
        prompt = ACCIDENT_SITUATION_PROMPT
      } else {
        // 従来のシチュエーション選択
        let pr = generatedPrompts

        if (!pr) {
          const base64 = await fileToBase64(await compressImage(originalImageFile))
          const pRes = await fetch('/api/gemini/generate-prompts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
              imageBase64: base64,
              ...(selectedLocation
                ? { longitude: selectedLocation[0], latitude: selectedLocation[1] }
                : {}),
            }),
          })
          if (pRes.ok) {
            const pjson = await pRes.json()
            const prompts = pjson?.prompts as
              | {
                  vizPrompt?: string
                  simulationPrompts?: { earthquake: string; typhoon: string; flood: string | null; fire: string }
                  riskObservation?: { tableMarkdown?: string }
                }
              | undefined
            if (prompts) {
              pr = {
                vizPrompt: prompts.vizPrompt,
                simulationPrompts: prompts.simulationPrompts,
                riskObservationTable: prompts.riskObservation?.tableMarkdown,
              }
              setGeneratedPrompts(pr)
            }
          }
        }

        if (situation === 'viz') prompt = pr?.vizPrompt || ''
        else if (situation === 'earthquake') prompt = pr?.simulationPrompts?.earthquake || ''
        else if (situation === 'typhoon') prompt = pr?.simulationPrompts?.typhoon || ''
        else if (situation === 'flood') prompt = pr?.simulationPrompts?.flood || ''
        else if (situation === 'fire') prompt = pr?.simulationPrompts?.fire || ''
      }

      if (!prompt) {
        setAutoGenError('プロンプトの取得に失敗しました。もう一度お試しください。')
        return
      }

      const compressed = await compressImage(originalImageFile, { targetMaxSize: 1.5 * 1024 * 1024 })
      const fd = new FormData()
      fd.append('image', compressed)
      const withRegions = (!useCustomPrompt && situation === 'viz') ? `${prompt}\n${buildRegionConstraints(lastHazards)}` : prompt
      fd.append('prompt', withRegions)
      fd.append('generationMode', useCustomPrompt ? 'disaster' : 'standard')
      if (useCustomPrompt && selectedPromptId) fd.append('promptId', selectedPromptId)
      appendImageGenerationContext(
        fd,
        useCustomPrompt ? 'custom' : situation,
        selectedLocation,
      )
      const res = await fetch('/api/gemini/generate-image', { method: 'POST', body: fd })
      if (!res.ok) {
        const errorBody = await res.text()
        const detail = errorBody ? `: ${errorBody.slice(0, 200)}` : ''
        throw new Error(`画像生成に失敗しました (${res.status})${detail}`)
      }

      const json = await res.json()
      const imgs = Array.isArray(json.images) ? (json.images as { dataUrl: string }[]) : []
      const ok = imgs.slice(0, 2)

      if (ok.length) {
        const suffix = useCustomPrompt && selectedPromptId ? selectedPromptId : situation
        // Convert API data URLs to blob URLs to prevent state bloat
        const converted = await Promise.all(
          ok.map((im, idx: number) => dataUrlToFileAndBlobUrl(im.dataUrl, `regen-${suffix}-${idx}.png`)),
        )
        setProcessedImageFiles(prev => [...prev, ...converted.map(c => c.file)])
        setProcessedImagePreviews(prev => [...prev, ...converted.map(c => c.blobUrl)])
      } else {
        setAutoGenError(json.warning || '画像生成に失敗しました。')
      }

      setActiveImageTab('processed')
    } catch (error) {
      setAutoGenError(handleError(error, '不明なエラーが発生しました。'))
    } finally {
      setRegenLoading(false)
    }
  }

  // 全プロンプトを一括生成
  const batchGenerateAll = async () => {
    if (!originalImageFile) {
      toast({
        title: '元写真をアップロードしてください',
        description: '「元写真」タブから通学路の写真を撮影またはアップロードしてください。',
        variant: 'destructive',
      })
      return
    }
    setBatchLoading(true)
    setBatchImages([])
    setShowBatchResults(true)

    try {
      const compressed = await compressImage(originalImageFile, { targetMaxSize: 1.5 * 1024 * 1024 })
      const results: Array<{ promptId: string; name: string; shortName: string; targetAudience: TargetAudience; blobUrl: string; file: File }> = []

      for (let i = 0; i < allPrompts.length; i++) {
        const p = allPrompts[i]
        setBatchProgress({ current: i + 1, total: allPrompts.length, currentName: p.name })
        try {
          const fd = new FormData()
          fd.append('image', compressed)
          fd.append('prompt', p.prompt)
          fd.append('generationMode', 'disaster')
          fd.append('promptId', p.id)
          appendImageGenerationContext(fd, 'custom', selectedLocation)
          const res = await fetch('/api/gemini/generate-image', { method: 'POST', body: fd })
          if (res.ok) {
            const json = await res.json()
            const imgs = Array.isArray(json.images) ? (json.images as { dataUrl: string }[]) : []
            if (imgs[0]) {
              const { file, blobUrl } = await dataUrlToFileAndBlobUrl(imgs[0].dataUrl, `batch-${p.id}.png`)
              results.push({ promptId: p.id, name: p.name, shortName: p.shortName, targetAudience: p.targetAudience, blobUrl, file })
              setBatchImages([...results])
            }
          }
        } catch {
          // 失敗したプロンプトはスキップして続行
        }
        if (i < allPrompts.length - 1) {
          await new Promise(r => setTimeout(r, 2000))
        }
      }
    } catch (error) {
      toast({
        title: '一括生成に失敗しました',
        description: handleError(error, '時間をおいて再度お試しください。'),
        variant: 'destructive',
      })
    } finally {
      setBatchProgress(null)
      setBatchLoading(false)
    }
  }

  // バッチ生成結果をレポートの加工画像に追加
  const addBatchImageToReport = (img: BatchSimulationImage) => {
    setProcessedImageFiles(prev => [...prev, img.file])
    setProcessedImagePreviews(prev => [...prev, fileToBlobUrl(img.file)])
    setActiveImageTab('processed')
    toast({ title: '追加しました', description: '加工画像に追加されました' })
  }

  // カテゴリ変更時にプロンプトIDをリセット
  const handleCategoryChange = (category: TargetAudience) => {
    setSelectedCategory(category)
    setSelectedPromptId("")
  }

  const handleProcessedImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    // ファイルサイズとタイプの検証
    const validations = await Promise.all(
      files.map(async (file) => {
        if (file.size > 10 * 1024 * 1024) {
          toast({
            title: "エラー",
            description: `${file.name}のサイズが10MBを超えています。`,
            variant: "destructive",
          })
          return { ok: false, file }
        }
        let validation
        try {
          validation = await validateImageFile(file)
        } catch {
          toast({
            title: "エラー",
            description: "画像の検証に失敗しました。別の画像をお試しください。",
            variant: "destructive",
          })
          return { ok: false, file }
        }
        if (!validation.ok) {
          toast({
            title: "エラー",
            description: validation.reason || `${file.name}は画像ファイルではありません。`,
            variant: "destructive",
          })
          return { ok: false, file }
        }
        return { ok: true, file }
      })
    )
    // 自分で選んだ加工画像も、1枚ずつぼかしてから使う(やめた写真は使わない)
    const validFiles: File[] = []
    for (const entry of validations) {
      if (!entry.ok) continue
      const masked = await requestMaskedPhoto(entry.file)
      if (masked) validFiles.push(masked.file)
    }
    if (processedFileInputRef.current) {
      processedFileInputRef.current.value = ""
    }

    if (validFiles.length > 0) {
      // プレビューURLを生成して配列に追加
      const newPreviews = validFiles.map((file) => URL.createObjectURL(file))
      newPreviews.forEach(registerBlobUrl)
      setProcessedImageFiles((prev) => [...prev, ...validFiles])
      setProcessedImagePreviews((prev) => [...prev, ...newPreviews])
      // 手動選択時も自動で「加工画像」タブへ切り替え
      setActiveImageTab("processed")
      setCameraError(null) // エラーをクリア
    }
  }

  // フォーム送信ハンドラー
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (step !== 2 || isSubmitting || !selectedLocation || !locationConfirmed || !dangerType || !dangerLevel) return

    // 入力検証
    if (!title.trim()) {
      toast({
        title: "エラー",
        description: "タイトルを入力してください。",
        variant: "destructive",
      })
      return
    }

    setIsSubmitting(true)
    setUploadProgress(0)

    try {
      // 送信前に圧縮して親へ渡す（実アップロードは API 側で実施）
      let compressedProcessedFiles: File[] = []
      if (processedImageFiles.length > 0) {
        compressedProcessedFiles = await Promise.all(
          processedImageFiles.map((file) =>
            compressImage(file, { maxDimension: 2048, jpegQuality: 0.82, targetMaxSize: 4.5 * 1024 * 1024 })
          )
        )
      }

      let compressedOriginalFile: File | null = null
      if (originalImageFile) {
        compressedOriginalFile = await compressImage(originalImageFile, {
          maxDimension: 2048,
          jpegQuality: 0.85,
          targetMaxSize: 4.5 * 1024 * 1024,
        })
      }

      const reportData: DangerReportSubmitPayload = {
        title,
        description: description || null,
        danger_type: dangerType,
        danger_level: dangerLevel,
        latitude: selectedLocation[1],
        longitude: selectedLocation[0],
        status: "published",
        route_context_id: selectedRouteId,
        route_context_name: selectedRouteName,
      }
      if (compressedOriginalFile) {
        reportData.originalImageFile = compressedOriginalFile
      }
      if (compressedProcessedFiles.length > 0) {
        reportData.processedImageFiles = compressedProcessedFiles
      }

      // 親コンポーネントの送信ハンドラーを呼び出し、report IDとimage URLを取得
      const result = await onSubmit(reportData)

      // 送信成功: かんりょう画面へ
      setStepDir(1)
      setStep(3)

      // Validate result before using for VLM analysis
      if (result?.reportId && result?.imageUrl) {
        // Store report metadata for VLM analysis
        setSubmittedReportId(result.reportId)
        setSubmittedImageUrl(result.imageUrl)

        // Trigger VLM analysis with validated data
        const additionalContext = `${title}${description ? ` - ${description}` : ""}`
        startVlmAnalysis({
          reportId: result.reportId,
          imageUrl: result.imageUrl,
          additionalContext,
        }).catch((err) => {
          console.warn("VLM分析は失敗しましたが、レポートは保存されています:", err)
        })
      }

      // Enrich report with accident statistics (fire-and-forget)
      // Call library function directly to avoid mutating hook state post-submit
      if (result?.reportId) {
        enrichReportWithAccidents(result.reportId).catch((err) => {
          console.warn("事故統計の保存に失敗:", err)
        })
      }
    } catch (error) {
      console.error("Error submitting report:", error)
      const errorMessage = error instanceof Error ? error.message : "不明なエラー"
      toast({
        title: "エラー",
        description: `報告の送信中にエラーが発生しました: ${errorMessage}`,
        variant: "destructive",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const showVlmPanel = vlmStatus !== "idle" || submittedReportId
  const extractedQuickSummary = extractSimulationQuickSummary(vlmResult)
  const preSubmitQuickSummary = extractPreSubmitSimulationQuickSummary(
    generatedPrompts?.riskObservationTable
  )
  const riskAnalysisFallback = riskAnalysis?.[0]
  const simulationQuickSummary =
    extractedQuickSummary ||
    preSubmitQuickSummary ||
    (riskAnalysisFallback
      ? {
          summary: riskAnalysisFallback.risk,
          action: riskAnalysisFallback.measure,
        }
      : null)
  const preferredSimulationHazardKey = extractedQuickSummary ? null : preSubmitQuickSummary?.hazardKey
  const previewSimulationImage = selectSimulationQuickSummaryImage(
    processedImageFiles,
    processedImagePreviews,
    preferredSimulationHazardKey
  )

  // 画像削除ハンドラー（元画像）— 再選択でやり直せるため確認ダイアログは出さない
  const handleRemoveOriginalImage = () => {
    setOriginalImageFile(null)
    setOriginalImagePreview(null)
    if (originalFileInputRef.current) {
      originalFileInputRef.current.value = ""
    }
    toast({ title: "しゃしんを けしたよ" })
  }

  // 画像削除ハンドラー（加工画像）
  const handleRemoveProcessedImage = (index: number) => {
    const targetUrl = processedImagePreviews[index]
    revokeBlobUrl(targetUrl)
    setProcessedImageFiles((prev) => prev.filter((_, i) => i !== index))
    setProcessedImagePreviews((prev) => prev.filter((_, i) => i !== index))
    if (processedFileInputRef.current) {
      processedFileInputRef.current.value = ""
    }
    toast({ title: "かこう画像を けしたよ" })
  }

  // ウィザードの前後移動
  const goBack = () => {
    setStepDir(-1)
    setStep((s) => Math.max(s - 1, 0))
  }

  const goNext = () => {
    if (missing.length > 0) return
    setStepDir(1)
    setStep((s) => Math.min(s + 1, 2))
  }


  // 画像プレビュー表示
  const handleShowPreview = (imageUrl: string | null) => {
    if (imageUrl) {
      setPreviewImage(imageUrl)
      setIsPreviewOpen(true)
    }
  }

  const selectedTypeInfo = DANGER_TYPES.find((t) => t.id === dangerType)
  const titleSuggestions = (dangerType && TITLE_SUGGESTIONS[dangerType]) || TITLE_SUGGESTIONS.other

  return (
    <div
      className={
        isMobileFullscreen ? "flex min-h-full flex-col px-4 pb-2 pt-3" : "flex flex-col p-4"
      }
      style={{ fontFamily: tankenTokens.font.family, overflowWrap: "anywhere" }}
      ref={wizardRef}
      data-testid="danger-report-wizard"
    >
      {/* ヘッダー - モバイルフルスクリーン時は親で表示するため非表示 */}
      {!isMobileFullscreen && (
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[17px] font-black" style={{ color: C.ink }}>
            {REPORT_ENTRY_LABEL}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="とじる"
            className={`grid h-10 w-10 place-items-center rounded-full border-2 bg-white ${tankenTokens.cls.focus}`}
            style={{ borderColor: tankenTokens.border.soft, color: C.inkSoft, boxShadow: tankenTokens.shadow.pressPaper }}
          >
            <X className="h-4 w-4" strokeWidth={2.6} />
          </button>
        </div>
      )}

      {/* あしあと(進捗) */}
      {step < 3 && (
        <div className="mb-4">
          <WizardTrail steps={WIZARD_STEPS} current={step} />
        </div>
      )}

      <form onSubmit={handleFormSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1">
          <StepSlider stepKey={step} direction={stepDir}>
            {/* ------------------------------------------------------ *
             * STEP 0: どんな きけん？
             * ------------------------------------------------------ */}
            {step === 0 && (
              <div className="space-y-4">
                {selectedRouteName && (
                  <div
                    data-testid="route-report-context"
                    className="rounded-[14px] border px-3 py-2"
                    style={{ background: C.skySoft, borderColor: "rgba(62,143,184,.25)" }}
                  >
                    <p className="text-[12.5px] font-black" style={{ color: "#2A6B8C" }}>
                      通学路「{selectedRouteName}」の報告として共有されるよ
                    </p>
                  </div>
                )}

                <aside
                  data-testid="report-privacy"
                  className="rounded-xl border bg-white/75 px-3 py-2 text-[12px] font-bold leading-relaxed"
                  style={{ color: C.inkSoft, borderColor: tankenTokens.border.soft }}
                >
                  {REPORT_PRIVACY_BEFORE_ENTRY} 表札や車のナンバーも隠してください。
                </aside>

                {/* ばしょ */}
                {selectedLocation ? (
                  <PaperCard tone="green" className="flex items-center gap-3 p-3">
                    <span
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 bg-white"
                      style={{ borderColor: "rgba(21,158,114,.4)" }}
                    >
                      <MapPin className="h-5 w-5" style={{ color: C.primary }} strokeWidth={2.6} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-black leading-tight" style={{ color: C.ink }}>
                        {withoutMap ? "GPSの現在地を使うよ" : `${pinLabel}にピンがあるよ`}
                      </p>
                      <p className="mt-0.5 text-[12px] font-bold leading-snug" style={{ color: C.inkSoft }}>
                        {withoutMap ? "場所が違うときは「住所や地図から選ぶ」を使ってね" : isMobileFullscreen
                          ? "ばしょを かえたいときは「地点を変更」からね"
                          : "ばしょを かえたいときは ちずを クリックしてね"}
                      </p>
                    </div>
                  </PaperCard>
                ) : (
                  <PaperCard tone="accent" className="flex items-center gap-3 p-3">
                    <MapPin className="h-5 w-5 shrink-0" style={{ color: C.accentStrong }} />
                    <p className="text-[13px] font-black" style={{ color: C.accentStrong }}>
                      {withoutMap ? "上のボタンで ばしょを えらんでね" : "ちずを タップして ばしょを えらんでね"}
                    </p>
                  </PaperCard>
                )}

                {selectedLocation && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={locationConfirmed}
                    data-testid={isGpsLocation ? "gps-confirm-toggle" : "location-confirm-toggle"}
                    onClick={() => setConfirmedLocation(locationConfirmed ? null : locationKey)}
                    className={`flex w-full items-center gap-3 rounded-[16px] border-2 p-3 text-left ${tankenTokens.cls.focus}`}
                    style={{
                      background: locationConfirmed ? C.primarySoft : C.sunSoft,
                      borderColor: locationConfirmed ? "rgba(21,158,114,.5)" : "rgba(226,168,18,.5)",
                    }}
                  >
                    <span
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 transition-colors"
                      style={{
                        background: locationConfirmed ? C.primary : "#fff",
                        borderColor: locationConfirmed ? C.primaryStrong : "rgba(67,57,43,.25)",
                      }}
                    >
                      {locationConfirmed && <Check className="h-4 w-4 text-white" strokeWidth={3.4} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13.5px] font-black leading-tight" style={{ color: C.ink }}>
                        {withoutMap ? "いまいる場所で報告するよ" : "ピンの場所を確認したよ"}
                      </span>
                      <span className="mt-0.5 block text-[12px] font-bold leading-snug" style={{ color: C.inkSoft }}>
                        {isGpsLocation ? "GPSは ずれることがあるよ。場所が合っているか確かめてね。" : "きけんを みつけた ばしょと あっているかな？"}
                      </span>
                    </span>
                  </button>
                )}

                <div>
                  <StepHeading hint="ちかいものを 1つ えらんでね">どんな きけん？</StepHeading>
                  <DangerTypePicker value={dangerType} onChange={setDangerType} />
                </div>

                <div>
                  <StepHeading hint="こどもに とっての あぶなさで えらぼう">どれくらい あぶない？</StepHeading>
                  <DangerLevelPicker value={dangerLevel} onChange={setDangerLevel} />
                </div>
              </div>
            )}

            {/* ------------------------------------------------------ *
             * STEP 1: しゃしん (任意)
             * ------------------------------------------------------ */}
            {step === 1 && (
              <div className="space-y-4">
                <StepHeading hint="なくても OK。あると みんなに つたわりやすいよ">
                  ばしょの しゃしんを とろう
                </StepHeading>

                <div className="flex gap-2">
                  <TankenButton
                    variant="paper"
                    className="flex-1"
                    onClick={() => {
                      if (originalFileInputRef.current) {
                        originalFileInputRef.current.removeAttribute("capture")
                        originalFileInputRef.current.click()
                      }
                    }}
                  >
                    <Upload className="h-4 w-4" strokeWidth={2.6} />
                    アルバム
                  </TankenButton>
                  <TankenButton
                    variant="green"
                    className="flex-[1.4]"
                    onClick={() => handleCameraAccess(originalFileInputRef)}
                  >
                    <Camera className="h-5 w-5" strokeWidth={2.6} />
                    カメラで パチリ
                  </TankenButton>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleOriginalImageSelect}
                    className="hidden"
                    ref={originalFileInputRef}
                  />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleProcessedImageSelect}
                    className="hidden"
                    ref={processedFileInputRef}
                    multiple
                  />
                </div>
                <p className="text-xs leading-relaxed" style={{ color: tankenTokens.color.inkSoft }} data-testid="photo-requirements">
                  JPEG・PNG・WebP(iPhone の写真もOK)。10MBまでの写真を選べます(送る前に自動で小さくします)。顔は自動でぼかし、ナンバーなどは指で隠してから使います。
                </p>

                {cameraError && (
                  <PaperCard tone="danger" className="p-3">
                    <p className="text-[12.5px] font-bold" style={{ color: C.danger }}>{cameraError}</p>
                    <p className="mt-1 text-[12px] font-bold" style={{ color: C.inkSoft }}>
                      アルバムから えらぶことも できるよ
                    </p>
                  </PaperCard>
                )}

                {originalImagePreview ? (
                  <div>
                    {/* ノートに貼った しゃしん */}
                    <motion.div
                      initial={reduceMotion ? false : { scale: 0.96, rotate: -1.6, opacity: 0 }}
                      animate={{ scale: 1, rotate: -0.8, opacity: 1 }}
                      transition={tankenTokens.spring}
                      className="relative mx-auto w-full max-w-[340px] rounded-[16px] border bg-white p-2 pb-3"
                      style={{ borderColor: tankenTokens.border.faint, boxShadow: tankenTokens.shadow.card }}
                    >
                      <div
                        className="relative h-44 w-full cursor-pointer overflow-hidden rounded-[10px]"
                        onClick={() => handleShowPreview(originalImagePreview)}
                      >
                        <NextImage
                          src={originalImagePreview}
                          alt="えらんだ しゃしん"
                          fill
                          className="object-cover"
                        />
                      </div>
                      <button
                        type="button"
                        aria-label="しゃしんを けす"
                        className={`absolute -right-2 -top-2 grid h-9 w-9 place-items-center rounded-full border-2 ${tankenTokens.cls.focus}`}
                        style={{ background: C.danger, borderColor: "#fff", color: "#fff", boxShadow: tankenTokens.shadow.soft }}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleRemoveOriginalImage()
                        }}
                      >
                        <X className="h-4 w-4" strokeWidth={3} />
                      </button>
                    </motion.div>

                    {/* AI 可視化 */}
                    <div className="mt-3">
                      <TankenButton
                        variant="sun"
                        className="w-full"
                        disabled={autoGenLoading}
                        testId="analyze-photo"
                        onClick={() => {
                          lastAutoGenKey.current = null
                          setManualAnalysisTriggered(true)
                        }}
                      >
                        {autoGenLoading ? (
                          <>
                            <Loader2 className="h-5 w-5 animate-spin" />
                            ルペが しらべてるよ…
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-5 w-5" strokeWidth={2.6} />
                            AIで きけんを みつける
                          </>
                        )}
                      </TankenButton>
                    </div>
                  </div>
                ) : (
                  <PaperCard className="flex h-32 items-center justify-center">
                    <div className="text-center">
                      <ImageIcon className="mx-auto h-8 w-8" style={{ color: C.inkSoft }} />
                      <p className="mt-1 text-[12.5px] font-bold" style={{ color: C.inkSoft }}>
                        まだ しゃしんが ないよ
                      </p>
                    </div>
                  </PaperCard>
                )}

                {autoGenError && (
                  <PaperCard tone="danger" className="p-3">
                    <p className="text-[12.5px] font-bold" style={{ color: C.danger }}>
                      うまく いかなかったみたい: {autoGenError}
                    </p>
                  </PaperCard>
                )}

                {/* 加工画像(AIが つくった「もしも」のしゃしん) */}
                {processedImagePreviews.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[13px] font-black" style={{ color: C.ink }}>
                      AIが つくった「もしも」のしゃしん
                    </p>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {processedImagePreviews.map((preview, idx) => (
                        <div
                          key={idx}
                          className="relative min-w-[140px] overflow-hidden rounded-[12px] border bg-white p-1"
                          style={{ borderColor: tankenTokens.border.faint, boxShadow: tankenTokens.shadow.soft }}
                        >
                          <div
                            className="relative h-28 w-full cursor-pointer overflow-hidden rounded-[8px]"
                            onClick={() => handleShowPreview(preview)}
                          >
                            {/* blob/data URL のため native img を使用(NextImage 最適化を回避) */}
                            <img
                              src={preview}
                              alt={`かこう画像 ${idx + 1}`}
                              className="absolute inset-0 h-full w-full object-cover"
                              loading="lazy"
                              onError={() => {
                                toast({
                                  title: "エラー",
                                  description: "加工画像の読み込みに失敗しました",
                                  variant: "destructive",
                                })
                              }}
                            />
                          </div>
                          <button
                            type="button"
                            aria-label="この画像を けす"
                            className={`absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full border-2 ${tankenTokens.cls.focus}`}
                            style={{ background: C.danger, borderColor: "#fff", color: "#fff" }}
                            onClick={(e) => {
                              e.stopPropagation()
                              handleRemoveProcessedImage(idx)
                            }}
                          >
                            <X className="h-3.5 w-3.5" strokeWidth={3} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* シチュエーション(「もしも」の条件) */}
                {originalImagePreview && (
                  <SimulationGenerationPanel
                    situation={situation}
                    onSituationChange={setSituation}
                    floodEnabled={floodSimulationEnabled}
                    floodDisabledReason={floodGateDisabledReason}
                    accidentEnabled={accidentSimulationEnabled}
                    accidentDisabledReason={accidentSimulationDisabledReason}
                    regenerationLoading={regenLoading}
                    hasOriginalImage={Boolean(originalImageFile)}
                    onRegenerate={regenerateSituation}
                    advancedOpen={useCustomPrompt}
                    onAdvancedOpenChange={setUseCustomPrompt}
                    selectedCategory={selectedCategory}
                    onCategoryChange={handleCategoryChange}
                    selectedPromptId={selectedPromptId}
                    onSelectedPromptChange={setSelectedPromptId}
                    showPromptDetails={showPromptDetails}
                    onShowPromptDetailsChange={setShowPromptDetails}
                    batchLoading={batchLoading}
                    batchProgress={batchProgress}
                    onBatchGenerate={batchGenerateAll}
                    batchImages={batchImages}
                    showBatchResults={showBatchResults}
                    onShowBatchResultsChange={setShowBatchResults}
                    onAddBatchImage={addBatchImageToReport}
                  />
                )}

                {/* 解析結果(想定リスク) */}
                {riskAnalysis && (
                  <PaperCard tone="sun" className="space-y-1.5 p-3">
                    <p className="text-[13.5px] font-black" style={{ color: C.ink }}>
                      ルペの はっけんメモ
                    </p>
                    {riskAnalysis.map((r, idx) => (
                      <p key={idx} className="text-[12.5px] font-bold leading-relaxed" style={{ color: C.inkSoft }}>
                        <span className="font-black" style={{ color: C.accentStrong }}>{r.category}</span>
                        ：{r.risk} ─ どうする？: {r.measure}
                      </p>
                    ))}
                  </PaperCard>
                )}

                {simulationQuickSummary && (
                  <SimulationQuickSummary
                    summary={simulationQuickSummary.summary}
                    action={simulationQuickSummary.action}
                    imageUrl={previewSimulationImage}
                  />
                )}
              </div>
            )}

            {/* ------------------------------------------------------ *
             * STEP 2: なまえを つけて おくる
             * ------------------------------------------------------ */}
            {step === 2 && (
              <div className="space-y-4">
                <div>
                  <StepHeading hint="タップでも えらべるよ">この ばしょに なまえを つけよう</StepHeading>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {titleSuggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setTitle(s)}
                        className={`rounded-full border-2 px-3 py-1.5 text-[12px] font-black ${tankenTokens.cls.focus}`}
                        style={{
                          background: title === s ? C.primarySoft : "#fff",
                          color: title === s ? C.primaryStrong : C.inkSoft,
                          borderColor: title === s ? "rgba(21,158,114,.45)" : "rgba(67,57,43,.14)",
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  <label htmlFor="title" className="sr-only">
                    この場所の名前
                  </label>
                  <Input
                    id="title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="れい: みとおしが わるい こうさてん"
                    maxLength={120}
                    required
                    data-testid="report-title"
                    className="h-12 rounded-[14px] border-2 bg-white text-[15px] font-bold"
                    style={{ borderColor: tankenTokens.border.soft, color: C.ink }}
                  />
                </div>

                <div>
                  <label htmlFor="description" className="mb-1 block text-[13px] font-black" style={{ color: C.ink }}>
                    くわしい メモ（なくても OK）
                  </label>
                  <Textarea
                    id="description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="れい: 夕方は くるまが スピードを だしていて こわい"
                    className="min-h-[84px] resize-none rounded-[14px] border-2 bg-white text-[14px] font-bold"
                    style={{ borderColor: tankenTokens.border.soft, color: C.ink }}
                    maxLength={1000}
                  />
                </div>

                {/* まとめカード */}
                <PaperCard className="space-y-2.5 p-3.5">
                  <p className="text-[13px] font-black" style={{ color: C.inkSoft }}>
                    おくる ないよう
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedTypeInfo && (
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-[12.5px] font-black"
                        style={{
                          background: selectedTypeInfo.soft,
                          borderColor: selectedTypeInfo.color,
                          color: C.ink,
                        }}
                      >
                        <selectedTypeInfo.icon className="h-3.5 w-3.5" style={{ color: selectedTypeInfo.color }} />
                        {selectedTypeInfo.label}
                      </span>
                    )}
                    <span
                      className="inline-flex items-center rounded-full border-2 px-3 py-1 text-[12.5px] font-black"
                      style={{ background: C.sunSoft, borderColor: C.sunDeep, color: C.ink }}
                    >
                      あぶなさ レベル{dangerLevel}
                    </span>
                    <span
                      className="inline-flex items-center gap-1 rounded-full border-2 px-3 py-1 text-[12.5px] font-black"
                      style={{ background: "#fff", borderColor: tankenTokens.border.soft, color: C.inkSoft }}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      しゃしん {originalImagePreview ? 1 + processedImagePreviews.length : processedImagePreviews.length}まい
                    </span>
                  </div>
                  {locationConfirmed && <p className="text-[13px] font-bold">{pinLabel}を確認済み</p>}
                  {!selectedLocation && (
                    <p className="text-[12px] font-black" style={{ color: C.danger }}>
                      {isMobileFullscreen
                        ? "ばしょが えらばれていないよ。「地点を変更」から えらんでね。"
                        : "ばしょが えらばれていないよ。ちずを クリックして えらんでね。"}
                    </p>
                  )}
                </PaperCard>

                {/* 交通事故データ(この場所の周辺情報) */}
                {selectedLocation && accidentStatsStatus !== "idle" && (
                  <div>
                    {accidentStatsStatus === "loading" && <AccidentStatsLoading />}
                    {accidentStatsStatus === "error" && (
                      <p className="text-[12px] font-bold" style={{ color: C.accentStrong }}>
                        事故統計の取得に失敗しました（報告には影響しません）
                      </p>
                    )}
                    {accidentStatsStatus === "loaded" && accidentStats && (
                      <AccidentStatsPanel stats={accidentStats} mode="compact" />
                    )}
                  </div>
                )}

                <p className="text-[12px] font-bold leading-relaxed" style={{ color: C.inkSoft }}>
                  住所推定のため、報告地点の概算座標（約100m精度）を外部の住所検索サービスへ送信します。
                  投稿した写真は危険度のAI分析のため、外部の AI サービスへ送信されます。
                  {PRODUCT_FACTS.moderation.kidsBeforeSend}
                </p>
              </div>
            )}

            {/* ------------------------------------------------------ *
             * STEP 3: かんりょう
             * ------------------------------------------------------ */}
            {step === 3 && (
              <div className="space-y-4 pb-4">
                <div className="flex flex-col items-center pt-4 text-center">
                  <motion.div
                    initial={reduceMotion ? false : { scale: 0, rotate: -20 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: "spring", stiffness: 320, damping: 18 }}
                    className="grid h-24 w-24 place-items-center rounded-full border-4"
                    style={{
                      background: C.primary,
                      borderColor: "rgba(67,57,43,.2)",
                      boxShadow: `0 5px 0 ${C.primaryStrong}, 0 18px 36px -16px rgba(12,122,85,.6)`,
                    }}
                  >
                    <Check className="h-12 w-12 text-white" strokeWidth={3.6} />
                  </motion.div>
                  <motion.h3
                    initial={reduceMotion ? false : { y: 10, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ ...tankenTokens.springSoft, delay: 0.12 }}
                    className="mt-4 text-[20px] font-black"
                    style={{ color: C.ink }}
                  >
                    報告できたよ！
                  </motion.h3>
                  <motion.p
                    initial={reduceMotion ? false : { y: 10, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ ...tankenTokens.springSoft, delay: 0.2 }}
                    className="mt-1.5 max-w-[300px] text-[13px] font-bold leading-relaxed"
                    style={{ color: C.inkSoft }}
                  >
                    {PRODUCT_FACTS.moderation.kidsAfterSend}
                  </motion.p>
                  {submittedReportId && (
                    <div
                      className="mt-4 w-full rounded-[16px] border p-3 text-left"
                      style={{ background: C.primarySoft, borderColor: "rgba(21,158,114,.3)" }}
                      aria-live="polite"
                    >
                      <p className="text-[12px] font-black" style={{ color: C.primaryStrong }}>受付番号</p>
                      <p className="mt-0.5 break-all text-[13px] font-bold" style={{ color: C.ink }}>{submittedReportId}</p>
                      <p className="mt-2 text-[12px] font-bold" style={{ color: C.inkSoft }}>状態: おとなが確認しています</p>
                    </div>
                  )}
                </div>

                {simulationQuickSummary && (
                  <SimulationQuickSummary
                    summary={simulationQuickSummary.summary}
                    action={simulationQuickSummary.action}
                    imageUrl={previewSimulationImage}
                  />
                )}

                {showVlmPanel && (
                  <VlmAnalysisPanel
                    status={vlmStatus}
                    result={vlmResult}
                    error={vlmError}
                    onRetry={retryVlmAnalysis}
                  />
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  {/* /map 上のウィザードでは同一ルートへの Link は何も起こさないため、
                      フォームを閉じて地図へ戻る。それ以外(/report 等)では /map へ遷移する */}
                  {pathname === "/map" ? (
                    <button
                      type="button"
                      onClick={onCancel}
                      className={`inline-flex min-h-12 items-center justify-center rounded-full px-5 text-sm font-black text-white ${tankenTokens.cls.focus}`}
                      style={{ background: C.primary, boxShadow: tankenTokens.shadow.pressGreen }}
                    >
                      ちずで見る
                    </button>
                  ) : (
                    <Link
                      href="/map"
                      className={`inline-flex min-h-12 items-center justify-center rounded-full px-5 text-sm font-black text-white ${tankenTokens.cls.focus}`}
                      style={{ background: C.primary, boxShadow: tankenTokens.shadow.pressGreen }}
                    >
                      ちずで見る
                    </Link>
                  )}
                  <Link
                    href="/mypage"
                    className={`inline-flex min-h-12 items-center justify-center rounded-full border-2 px-5 text-sm font-black ${tankenTokens.cls.focus}`}
                    style={{ background: C.card, borderColor: tankenTokens.border.soft, color: C.ink, boxShadow: tankenTokens.shadow.pressPaper }}
                  >
                    履歴を見る
                  </Link>
                </div>
                <TankenButton variant="paper" className="w-full" onClick={onCancel} testId="wizard-done-close">
                  とじる
                </TankenButton>
              </div>
            )}
          </StepSlider>
        </div>

        {/* フッターナビ */}
        {step < 3 && (
          <div
            className="sticky bottom-0 z-10 -mx-4 mt-5 px-4 pt-3"
            style={{
              background: "linear-gradient(180deg, rgba(251,245,233,0) 0%, #FBF5E9 34%)",
              paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.6rem)",
            }}
          >
            {step === 0 && (
              <p role="status" data-testid="report-missing" className="mb-1.5 rounded-lg bg-[#FBF5E9] px-1 py-1 text-center text-[13px] font-black" style={{ color: C.ink }}>
                {missing.length ? `未確認の項目　${missing.join("・")}` : "場所・種別・危険度を確認しました"}
              </p>
            )}
            <div className="flex gap-2">
              {step > 0 && (
                <TankenButton variant="paper" onClick={goBack} className="flex-1" testId="wizard-back">
                  <ArrowLeft className="h-4 w-4" strokeWidth={2.8} />
                  もどる
                </TankenButton>
              )}
              {step < 2 ? (
                <TankenButton variant="green" onClick={goNext} disabled={missing.length > 0} className="flex-[2]" testId="wizard-next">
                  つぎへ
                  <ArrowRight className="h-5 w-5" strokeWidth={2.8} />
                </TankenButton>
              ) : (
                <TankenButton
                  variant="accent"
                  type="submit"
                  disabled={isSubmitting || missing.length > 0 || !title.trim()}
                  className="flex-[2]"
                  testId="wizard-submit"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      {uploadProgress > 0 && uploadProgress < 100 ? `${Math.round(uploadProgress)}%` : "おくっているよ..."}
                    </>
                  ) : (
                    <>
                      <Send className="h-5 w-5" strokeWidth={2.6} />
                      おくる
                    </>
                  )}
                </TankenButton>
              )}
            </div>
          </div>
        )}
      </form>

      <ImagePreviewDialog isOpen={isPreviewOpen} imageUrl={previewImage} onClose={() => setIsPreviewOpen(false)} />
      {photoMaskerDialog}
    </div>
  )
}
