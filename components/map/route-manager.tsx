"use client"

import { useState, useCallback, useMemo, useRef, useEffect } from "react"
import dynamic from "next/dynamic"
import Map, { Layer, Source } from "react-map-gl/mapbox"
import type { MapRef, MapMouseEvent, MapTouchEvent } from "react-map-gl/mapbox"
import "mapbox-gl/dist/mapbox-gl.css"
import * as turf from "@turf/turf"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { RouteCard } from "@/components/routes/route-card"
import { RouteOverviewMap } from "@/components/routes/route-overview-map"
import { ChildSelector } from "@/components/routes/child-selector"
import { RouteComparisonTable } from "@/components/routes/route-comparison-table"
import { useToast } from "@/components/ui/use-toast"
import { useUserRoutes } from "@/hooks/use-user-routes"
import { useRouteDangerCounts } from "@/hooks/use-route-danger-counts"
import {
  Plus,
  RefreshCw,
  Undo2,
  MapIcon,
  AlertCircle,
  Route as RouteIcon,
  MousePointerClick,
  Pencil,
  Navigation,
  MapPin,
  Loader2,
  Search,
} from "lucide-react"
import type {
  UserRoute,
  CreateRouteInput,
  UpdateRouteInput,
  RouteSharePayload,
} from "@/lib/types"
import { DEFAULT_MAPBOX_STYLE, getMapboxToken } from "@/lib/mapbox-config"
import {
  getNationwideMapView,
  getRouteMapView,
  resolveRouteMapView,
} from "@/lib/map-center"
import { tankenTokens } from "@/lib/design/tanken"
import { CHILD_NICKNAME_MAX_LENGTH } from "@/lib/children-limits"
import { isUsableRouteLine, isValidCoordinates } from "@/lib/coordinates"
import { RouteLinePreview } from "@/components/routes/route-line-preview"

type InputMode = "click" | "draw" | "route"

type ViewMode = "list" | "creation" | "edit"

const COMPARISON_LIMIT = 3

function walkingLineBounds(points: [number, number][], start: [number, number] | null, end: [number, number] | null) {
  const [lng, lat] = points[0]
  const bounds: [number, number, number, number] = [lng, lat, lng, lat]
  // 徒歩経路の端が道路に補正されても、利用者が指定したピンも画面内に残す。
  for (const point of [start, ...points, end]) {
    if (!point) continue
    bounds[0] = Math.min(bounds[0], point[0])
    bounds[1] = Math.min(bounds[1], point[1])
    bounds[2] = Math.max(bounds[2], point[0])
    bounds[3] = Math.max(bounds[3], point[1])
  }
  return bounds
}

function readComparison(key: string) {
  try {
    const ids: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]")
    return Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === "string"))].slice(0, COMPARISON_LIMIT) : []
  } catch {
    return []
  }
}

interface RouteManagerProps {
  onRouteSelect?: (route: UserRoute) => void
}

// PDF/image report generation pulls browser-only canvas libraries. Load it
// only after a user opens the dialog so it never enters the Worker bundle.
const RouteDangerReportDialog = dynamic(
  () => import("@/components/routes/route-danger-report-dialog").then(
    (module) => module.RouteDangerReportDialog,
  ),
  { ssr: false },
)

export function pruneComparisonRouteIds(
  previousRouteIds: string[],
  visibleRoutes: Pick<UserRoute, "id">[]
) {
  const nextRouteIds = previousRouteIds.filter((routeId) =>
    visibleRoutes.some((route) => route.id === routeId)
  )

  return nextRouteIds.length === previousRouteIds.length ? previousRouteIds : nextRouteIds
}


interface RouteFormFieldsProps {
  routeName: string
  routeDescription: string
  childName: string
  /** すでに登録している呼び名(入力の候補に出す) */
  childNicknameOptions: readonly string[]
  validationError: string | null
  error: string | null
  onRouteNameChange: (value: string) => void
  onRouteDescriptionChange: (value: string) => void
  onChildNameChange: (value: string) => void
}

function RouteFormFields({
  routeName,
  routeDescription,
  childName,
  childNicknameOptions,
  validationError,
  error,
  onRouteNameChange,
  onRouteDescriptionChange,
  onChildNameChange,
}: RouteFormFieldsProps) {
  return (
    <>
      <div className="space-y-2">
        <label htmlFor="route-name" className="text-sm font-medium">ルート名 *</label>
        <Input
          id="route-name"
          data-testid="route-name-input"
          value={routeName}
          onChange={(e) => onRouteNameChange(e.target.value)}
          placeholder="例：通学路A"
          maxLength={100}
        />
      </div>

      <div className="space-y-2">
        <label htmlFor="route-note" className="text-sm font-medium">説明（任意）</label>
        <Textarea
          id="route-note"
          maxLength={2000}
          data-testid="route-description-input"
          value={routeDescription}
          onChange={(e) => onRouteDescriptionChange(e.target.value)}
          placeholder="ルートの説明を入力"
          rows={2}
        />
      </div>

      <div className="space-y-2">
        <label htmlFor="route-child-nickname" className="text-sm font-medium">お子さまの呼び名（任意）</label>
        <Input
          id="route-child-nickname"
          data-testid="child-name-input"
          value={childName}
          onChange={(e) => onChildNameChange(e.target.value)}
          placeholder="例：さくちゃん"
          maxLength={CHILD_NICKNAME_MAX_LENGTH}
          list={childNicknameOptions.length > 0 ? "route-child-nickname-options" : undefined}
          aria-describedby="route-child-nickname-hint"
        />
        {childNicknameOptions.length > 0 && (
          <datalist id="route-child-nickname-options">
            {childNicknameOptions.map((nickname) => <option key={nickname} value={nickname} />)}
          </datalist>
        )}
        <p id="route-child-nickname-hint" className="text-xs text-muted-foreground">
          本名ではなく、家族で使う呼び名を入れてください。空欄なら家族共通の通学路になります。
        </p>
      </div>

      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground" data-testid="route-privacy-note">
        自宅と学校が分からないよう、道すじの両端それぞれ200m以上は保存せず(約450m未満の短い道すじと「粗く保存」の道すじは保存しません)、出発地・到着地は約1km(「粗く保存」では約10km)の粗さ、住所は市区町村までにして保存します。通学路を作った端末にだけ元の線を残し、その端末でだけ全体を表示します。
      </p>

      {(validationError || error) && (
        <p className="text-sm text-destructive">{validationError || error}</p>
      )}
    </>
  )
}

interface RouteFormActionsProps {
  onCancel: () => void
  onSave: () => void
  disabled?: boolean
  hintId?: string
}

function RouteFormActions({ onCancel, onSave, disabled, hintId }: RouteFormActionsProps) {
  return (
    <div className="flex justify-end gap-2">
      <Button
        data-testid="cancel-route-button"
        variant="outline"
        onClick={onCancel}
      >
        キャンセル
      </Button>
      <Button data-testid="save-route-button" aria-describedby={hintId} disabled={disabled} onClick={onSave}>
        保存
      </Button>
    </div>
  )
}

/**
 * 一覧をまだ一度も取れていないあいだだけ、一覧の場所に出す軽いスケルトン。
 * 見出しはすぐ出し、カード2枚と地図の枠で読み込み後のレイアウトに近づける。
 */
function RouteListSkeleton() {
  const block = { background: tankenTokens.color.paperDeep }

  return (
    <div data-testid="route-manager" className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <RouteIcon className="h-5 w-5" />
          通学路一覧
        </h2>
        <div aria-hidden="true" className="h-9 w-28 rounded-full motion-safe:animate-pulse" style={block} />
      </div>
      <div data-testid="route-manager-loading" role="status" className="space-y-3">
        <span className="sr-only">通学路を読み込んでいます</span>
        {[0, 1].map((index) => (
          <div
            key={index}
            aria-hidden="true"
            className="h-36 w-full motion-safe:animate-pulse"
            style={{ ...block, borderRadius: tankenTokens.radius.card }}
          />
        ))}
        <div aria-hidden="true" className="h-64 w-full rounded-lg motion-safe:animate-pulse" style={block} />
      </div>
    </div>
  )
}

export function RouteManager({ onRouteSelect }: RouteManagerProps) {
  const { toast } = useToast()
  const userRoutes = useUserRoutes()
  const {
    routes,
    primaryRoute,
    isLoading,
    error,
    addRoute,
    updateRoute,
    deleteRoute,
    setPrimaryRoute,
    refreshRoutes,
  } = userRoutes
  const childProfiles = userRoutes.childProfiles ?? [{ id: "all", label: "すべて", routeCount: routes.length }]
  const childNicknameOptions = useMemo(
    () => [...new Set(childProfiles.filter((profile) => profile.id !== "all" && profile.id !== "shared").map((profile) => profile.label))],
    [childProfiles]
  )

  const mapToken = useMemo(() => getMapboxToken(), [])

  const [viewMode, setViewMode] = useState<ViewMode>("list")
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null)
  const [selectedChildId, setSelectedChildId] = useState("all")
  const [comparisonRouteIds, setComparisonRouteIds] = useState<string[]>([])
  const comparisonKey = routes[0]?.user_id ? `pg:route-comparison:${routes[0].user_id}` : null
  const restoredKey = useRef<string | null>(null)
  const comparisonRef = useRef<HTMLElement>(null)
  const moveToComparison = useRef(false)
  const [editingRoute, setEditingRoute] = useState<UserRoute | null>(null)
  const [routeToDelete, setRouteToDelete] = useState<UserRoute | null>(null)
  const [routeForReport, setRouteForReport] = useState<UserRoute | null>(null)

  // Form state
  const [routeName, setRouteName] = useState("")
  const [routeDescription, setRouteDescription] = useState("")
  const [childName, setChildName] = useState("")
  const [creationPoints, setCreationPoints] = useState<[number, number][]>([])
  // 既に確認した線そのものだけを保存対象とし、描き直しや「戻す」で確認を解除する。
  const [confirmedLine, setConfirmedLine] = useState<typeof creationPoints | null>(null)
  const [renderedLine, setRenderedLine] = useState<typeof creationPoints | null>(null)
  const [walkingMetrics, setWalkingMetrics] = useState<Pick<CreateRouteInput, "distance_meters" | "estimated_time_minutes">>({})
  const [isSaving, setIsSaving] = useState(false)
  const directionsRequest = useRef<AbortController | null>(null)
  useEffect(() => () => directionsRequest.current?.abort(), [])
  const [validationError, setValidationError] = useState<string | null>(null)
  const [pointLat, setPointLat] = useState("")
  const [pointLng, setPointLng] = useState("")

  // Drawing mode state
  const [inputMode, setInputMode] = useState<InputMode>("route")
  const [isDrawing, setIsDrawing] = useState(false)
  const mapRef = useRef<MapRef | null>(null)
  const lastPointRef = useRef<[number, number] | null>(null)

  // Route search mode state
  const [startPoint, setStartPoint] = useState<[number, number] | null>(null)
  const [endPoint, setEndPoint] = useState<[number, number] | null>(null)
  const [startAddressLabel, setStartAddressLabel] = useState<string | null>(null)
  const [endAddressLabel, setEndAddressLabel] = useState<string | null>(null)
  const [isLoadingRoute, setIsLoadingRoute] = useState(false)

  // Location search state
  const [searchQuery, setSearchQuery] = useState("")
  const [searchResults, setSearchResults] = useState<
    { id: string; place_name: string; center: [number, number] }[]
  >([])
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState(false)
  const [showSearchResults, setShowSearchResults] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)

  // Minimum distance between points during drawing (in meters)
  const MIN_POINT_DISTANCE = 10

  // Close search results when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setShowSearchResults(false)
      }
    }

    document.addEventListener("mousedown", handleClickOutside)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [])

  // Location search function
  const handleLocationSearch = useCallback(async (e?: React.FormEvent) => {
    if (e) e.preventDefault()

    if (!searchQuery.trim()) return

    setIsSearching(true)
    setSearchError(false)
    setSearchResults([])
    setShowSearchResults(true)

    try {
      const response = await fetch(
        `/api/mapbox/geocode?query=${encodeURIComponent(searchQuery)}&country=jp&language=ja`
      )
      if (!response.ok) throw new Error("住所検索に失敗しました")
      const data = await response.json()

      if (Array.isArray(data) && data.length > 0) {
        setSearchResults(
          data.filter((feature) => typeof feature?.place_name === "string" &&
            Array.isArray(feature.center) && isValidCoordinates(feature.center[1], feature.center[0]))
        )
      } else {
        setSearchResults([])
      }
    } catch {
      setSearchError(true)
      setSearchResults([])
    } finally {
      setIsSearching(false)
    }
  }, [searchQuery])

  const pointsGeoJson = useMemo((): GeoJSON.FeatureCollection => {
    return {
      type: "FeatureCollection" as const,
      features: creationPoints.map((coordinate, index) => ({
        type: "Feature" as const,
        properties: { index },
        geometry: {
          type: "Point" as const,
          coordinates: coordinate,
        },
      })),
    }
  }, [creationPoints])

  const lineGeoJson = useMemo((): GeoJSON.FeatureCollection => {
    return {
      type: "FeatureCollection" as const,
      features:
        creationPoints.length >= 2
          ? [
              {
                type: "Feature" as const,
                properties: {},
                geometry: {
                  type: "LineString" as const,
                  coordinates: creationPoints,
                },
              },
            ]
          : [],
    }
  }, [creationPoints])

  const formatPointLabel = useCallback((point: [number, number]) => {
    return `${point[1].toFixed(4)}, ${point[0].toFixed(4)}`
  }, [])

  const formatRouteDistance = useCallback((meters: number | null) => {
    if (meters === null) {
      return "距離情報なし"
    }
    if (meters < 1000) {
      return `${meters}m`
    }
    return `${(meters / 1000).toFixed(1)}km`
  }, [])

  const formatRouteTime = useCallback((minutes: number | null) => {
    if (minutes === null) {
      return "時間情報なし"
    }
    return `${minutes}分`
  }, [])

  const formatUpdatedAtLabel = useCallback((updatedAt: string) => {
    const parsedDate = new Date(updatedAt)
    if (Number.isNaN(parsedDate.getTime())) {
      return "更新日時不明"
    }

    return new Intl.DateTimeFormat("ja-JP", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(parsedDate)
  }, [])

  const buildRouteSharePayload = useCallback(
    (route: UserRoute): RouteSharePayload => {
      const updatedAtLabel = formatUpdatedAtLabel(route.updated_at)
      const cautionText = route.description?.trim() || "要注意点はアプリで確認してください"

      return {
        routeId: route.id,
        title: route.name,
        updatedAtLabel,
        text: [
          `${route.name}`,
          `出発地: ${route.start_address}`,
          `到着地: ${route.end_address}`,
          `距離: ${formatRouteDistance(route.distance_meters)}`,
          `所要時間: ${formatRouteTime(route.estimated_time_minutes)}`,
          `要注意点: ${cautionText}`,
          `更新日時: ${updatedAtLabel}`,
        ].join("\n"),
      }
    },
    [formatRouteDistance, formatRouteTime, formatUpdatedAtLabel]
  )

  // 呼び名だけを送る。サーバーが子どもの登録(children)を探すか作り、通学路にはその id だけを持たせる
  const buildRouteChildFields = useCallback((rawChildName: string) => {
    const normalizedChildName = rawChildName.trim()
    return { child_name: normalizedChildName || null }
  }, [])

  const resetFormState = useCallback(() => {
    directionsRequest.current?.abort()
    setWalkingMetrics({})
    setConfirmedLine(null)
    setRenderedLine(null)
    setInputMode("route")
    setRouteName("")
    setRouteDescription("")
    setChildName("")
    setCreationPoints([])
    setValidationError(null)
    setEditingRoute(null)
    setPointLat("")
    setPointLng("")
    setIsDrawing(false)
    lastPointRef.current = null
    setStartPoint(null)
    setEndPoint(null)
    setStartAddressLabel(null)
    setEndAddressLabel(null)
    setIsLoadingRoute(false)
    setSearchQuery("")
    setSearchResults([])
    setShowSearchResults(false)
  }, [])

  const handleRouteClick = useCallback(
    (route: UserRoute) => {
      setSelectedRouteId(route.id)
      onRouteSelect?.(route)
    },
    [onRouteSelect]
  )

  const handleToggleCompareRoute = useCallback((route: UserRoute) => {
    const removing = comparisonRouteIds.includes(route.id)
    const ids = removing
      ? comparisonRouteIds.filter(id => id !== route.id)
      : [...comparisonRouteIds, route.id]
    if (ids.length > COMPARISON_LIMIT) return
    moveToComparison.current = !removing
    setComparisonRouteIds(ids)
    if (comparisonKey) {
      try {
        // 同じタブ・同じ利用者の選択だけを復元。名前・位置は記録しない。
        sessionStorage.setItem(comparisonKey, JSON.stringify(ids))
      } catch {
        // 端末の保存が無効でも画面内では選択できる。
      }
    }
  }, [comparisonKey, comparisonRouteIds])

  const handleAddRouteClick = useCallback(() => {
    resetFormState()
    if (selectedChildId !== "all" && selectedChildId !== "shared") {
      const selectedChild = childProfiles.find((profile) => profile.id === selectedChildId)
      setChildName(selectedChild?.label ?? "")
    }
    setViewMode("creation")
  }, [childProfiles, resetFormState, selectedChildId])

  const handleEditClick = useCallback((route: UserRoute) => {
    setEditingRoute(route)
    setRouteName(route.name)
    setRouteDescription(route.description || "")
    setChildName([...(route.child_name || "")].slice(0, CHILD_NICKNAME_MAX_LENGTH).join(""))
    setValidationError(null)
    setViewMode("edit")
  }, [])

  const handleDeleteClick = useCallback((route: UserRoute) => {
    setRouteToDelete(route)
  }, [])

  const filteredRoutes = useMemo(() => {
    if (selectedChildId === "all") {
      return routes
    }

    // 子どもは呼び名で見分ける(移行前の id と新しい id の通学路を、同じ子の通学路として出す)
    if (selectedChildId === "shared") return routes.filter((route) => !route.child_name?.trim())
    const selectedLabel = childProfiles.find((profile) => profile.id === selectedChildId)?.label
    return routes.filter((route) => route.child_name?.trim() === selectedLabel)
  }, [childProfiles, routes, selectedChildId])

  const comparisonRoutes = useMemo(
    () => routes.filter((route) => comparisonRouteIds.includes(route.id)),
    [comparisonRouteIds, routes]
  )

  const {
    counts: routeDangerCounts,
    isLoading: isRouteDangerCountsLoading,
  } = useRouteDangerCounts(routes)

  useEffect(() => {
    if (!moveToComparison.current) return
    moveToComparison.current = false
    const result = comparisonRef.current
    if (!result) return
    result.focus({ preventScroll: true })
    result.scrollIntoView?.({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })
  }, [comparisonRouteIds])

  // 作成・編集マップの最初の表示: 編集中のルート → 登録ルート → 日本全体（東京には寄せない）。
  // initialViewState はマップを開いたときだけ読まれる。
  const editorInitialViewState = useMemo(() => {
    const view =
      (editingRoute ? getRouteMapView(editingRoute) : null) ??
      resolveRouteMapView(primaryRoute ?? null, routes) ??
      getNationwideMapView()
    return { longitude: view.center[0], latitude: view.center[1], zoom: view.zoom }
  }, [editingRoute, primaryRoute, routes])

  useEffect(() => {
    if (isLoading) return
    const restore = restoredKey.current !== comparisonKey
    restoredKey.current = comparisonKey
    const saved = restore && comparisonKey ? readComparison(comparisonKey) : []
    setComparisonRouteIds(prev => pruneComparisonRouteIds(restore ? saved : prev, routes))
  }, [comparisonKey, isLoading, routes])

  useEffect(() => {
    setSelectedRouteId((prev) =>
      prev && !filteredRoutes.some((route) => route.id === prev) ? null : prev
    )
  }, [filteredRoutes])

  useEffect(() => {
    if (!childProfiles.some((profile) => profile.id === selectedChildId)) {
      setSelectedChildId("all")
    }
  }, [childProfiles, selectedChildId])

  const handleGenerateReportClick = useCallback((route: UserRoute) => {
    setRouteForReport(route)
  }, [])

  const handleShareRoute = useCallback(
    async (route: UserRoute) => {
      const payload = buildRouteSharePayload(route)

      try {
        if (typeof navigator.share === "function") {
          await navigator.share({
            title: payload.title,
            text: payload.text,
          })
          toast({
            title: "共有シートを開きました",
            description: "家族向けに通学路情報を共有できます。",
          })
          return
        }

        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(payload.text)
          toast({
            title: "共有内容をコピーしました",
            description: "家族向けメッセージを貼り付けて共有できます。",
          })
          return
        }

        toast({
          title: "共有できませんでした",
          description: "この端末では共有機能が利用できません。",
          variant: "destructive",
        })
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return
        }

        toast({
          title: "共有できませんでした",
          description: "時間をおいて再度お試しください。",
          variant: "destructive",
        })
      }
    },
    [buildRouteSharePayload, toast]
  )

  const handleCloseReportDialog = useCallback(() => {
    setRouteForReport(null)
  }, [])

  const handleSetPrimaryClick = useCallback(
    async (route: UserRoute) => {
      await setPrimaryRoute(route.id)
    },
    [setPrimaryRoute]
  )

  const handleCancelClick = useCallback(() => {
    resetFormState()
    setViewMode("list")
  }, [resetFormState])

  const handleUndoPoint = useCallback(() => {
    setValidationError(null)
    if (inputMode !== "route") {
      setCreationPoints(prev => prev.slice(0, -1))
      return
    }
    directionsRequest.current?.abort()
    setIsLoadingRoute(false)
    setWalkingMetrics({})
    setSearchQuery("")
    if (endPoint && startPoint) {
      setEndPoint(null)
      setEndAddressLabel(null)
      setCreationPoints([startPoint])
    } else {
      setStartPoint(null)
      setStartAddressLabel(null)
      setCreationPoints([])
    }
  }, [inputMode, startPoint, endPoint])

  const appendPoint = useCallback((lng: number, lat: number, clearInputs: boolean) => {
    setCreationPoints((prev) => [...prev, [lng, lat]])
    if (clearInputs) {
      setPointLat("")
      setPointLng("")
    }
    setValidationError(null)
  }, [])

  const handleAddPoint = useCallback(() => {
    const lat = Number(pointLat)
    const lng = Number(pointLng)

    if (!pointLat.trim() || !pointLng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      setValidationError("緯度・経度を数値で入力してください")
      return
    }

    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setValidationError("緯度・経度の範囲が正しくありません")
      return
    }

    appendPoint(lng, lat, true)
  }, [appendPoint, pointLat, pointLng])

  // Fetch route from Mapbox Directions API
  const fetchRouteFromAPI = useCallback(
    async (start: [number, number], end: [number, number]) => {
      directionsRequest.current?.abort()
      const request = new AbortController()
      directionsRequest.current = request
      setWalkingMetrics({})
      if (start[0] === end[0] && start[1] === end[1]) {
        setValidationError("開始地点と終了地点は別の場所を選んでください。")
        return
      }
      setIsLoadingRoute(true)
      setValidationError(null)

      try {
        const response = await fetch("/api/mapbox/directions", {
          signal: request.signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "getRoute",
            waypoints: [
              { coordinates: start },
              { coordinates: end },
            ],
            profile: "walking",
            geometries: "geojson",
            overview: "full",
          }),
        })

        if (!response.ok) {
          throw new Error("ルートの取得に失敗しました")
        }

        const data = await response.json()

        if (request.signal.aborted) return
        const route = data.routes?.[0]
        const line = route?.geometry?.coordinates
        if (!isUsableRouteLine({ type: "LineString", coordinates: line })) {
          throw new Error("歩けるルートが見つかりませんでした")
        }
        setCreationPoints(line)
        setWalkingMetrics({
          distance_meters: Number.isFinite(route.distance) && route.distance >= 1 ? Math.round(route.distance) : undefined,
          estimated_time_minutes: Number.isFinite(route.duration) && route.duration > 0 ? Math.ceil(route.duration / 60) : undefined,
        })
      } catch (err) {
        if (request.signal.aborted) return
        setValidationError(
          err instanceof Error ? err.message : "ルートの取得に失敗しました"
        )
      } finally {
        if (!request.signal.aborted) setIsLoadingRoute(false)
      }
    },
    []
  )

  // Handle search result click. In auto-route mode, use results as start/end points.
  const handleSearchResultClick = useCallback(
    (result: { center: [number, number]; place_name: string }) => {
      if (mapRef.current) {
        mapRef.current.flyTo({
          center: result.center,
          zoom: 14,
          duration: 1500,
        })
      }

      if (viewMode === "creation" && inputMode === "route") {
        if (!startPoint) {
          setStartPoint(result.center)
          setStartAddressLabel(result.place_name)
          setCreationPoints([result.center])
          setValidationError(null)
        } else if (!endPoint) {
          setEndPoint(result.center)
          setEndAddressLabel(result.place_name)
          void fetchRouteFromAPI(startPoint, result.center)
        }
      }

      setShowSearchResults(false)
      setSearchQuery(viewMode === "creation" && inputMode === "route" ? "" : result.place_name)
    },
    [endPoint, fetchRouteFromAPI, inputMode, startPoint, viewMode]
  )

  // Handle map click for route mode (set start/end points)
  const handleRoutePointClick = useCallback(
    (event: MapMouseEvent) => {
      if (viewMode !== "creation" || inputMode !== "route") {
        return
      }

      const clickedPoint: [number, number] = [event.lngLat.lng, event.lngLat.lat]

      if (!startPoint) {
        setStartPoint(clickedPoint)
        setStartAddressLabel(null)
        setCreationPoints([clickedPoint])
        setValidationError(null)
      } else if (!endPoint) {
        setEndPoint(clickedPoint)
        setEndAddressLabel(null)
        // Fetch route when both points are set
        fetchRouteFromAPI(startPoint, clickedPoint)
      }
    },
    [viewMode, inputMode, startPoint, endPoint, fetchRouteFromAPI]
  )

  // Reset route points
  const handleResetRoutePoints = useCallback(() => {
    directionsRequest.current?.abort()
    setIsLoadingRoute(false)
    setWalkingMetrics({})
    setSearchQuery("")
    setSearchResults([])
    setShowSearchResults(false)
    setStartPoint(null)
    setEndPoint(null)
    setStartAddressLabel(null)
    setEndAddressLabel(null)
    setCreationPoints([])
    setValidationError(null)
  }, [])

  const handleMapClick = useCallback(
    (event: MapMouseEvent) => {
      if (viewMode !== "creation") return

      if (inputMode === "click") {
        appendPoint(event.lngLat.lng, event.lngLat.lat, false)
      } else if (inputMode === "route") {
        handleRoutePointClick(event)
      }
    },
    [appendPoint, viewMode, inputMode, handleRoutePointClick]
  )

  // Calculate distance between two points in meters
  const getDistanceMeters = useCallback(
    (point1: [number, number], point2: [number, number]): number => {
      const from = turf.point(point1)
      const to = turf.point(point2)
      // @ts-expect-error - turf types are not fully compatible
      return turf.distance(from, to, { units: "meters" })
    },
    []
  )

  // Simplify the drawn route to reduce point count
  const simplifyRoute = useCallback(
    (points: [number, number][]): [number, number][] => {
      if (points.length < 3) return points

      // @ts-expect-error - turf types are not fully compatible
      const line = turf.lineString(points)
      // Tolerance in kilometers (about 5 meters)
      // @ts-expect-error - turf types are not fully compatible
      const simplified = turf.simplify(line, {
        tolerance: 0.005,
        highQuality: true,
      })

      return simplified.geometry.coordinates as [number, number][]
    },
    []
  )

  // Handle drawing start (mouse down or touch start)
  const handleDrawStart = useCallback(
    (event: MapMouseEvent) => {
      if (viewMode !== "creation" || inputMode !== "draw") {
        return
      }

      event.preventDefault()
      setIsDrawing(true)
      const point: [number, number] = [event.lngLat.lng, event.lngLat.lat]
      setCreationPoints([point])
      lastPointRef.current = point
      setValidationError(null)

      // Disable map panning during drawing
      if (mapRef.current) {
        mapRef.current.getMap().dragPan.disable()
      }
    },
    [viewMode, inputMode]
  )

  // Handle drawing move (mouse move or touch move)
  const handleDrawMove = useCallback(
    (event: MapMouseEvent) => {
      if (!isDrawing || viewMode !== "creation" || inputMode !== "draw") {
        return
      }

      const newPoint: [number, number] = [event.lngLat.lng, event.lngLat.lat]

      // Only add point if it's far enough from the last point
      if (lastPointRef.current) {
        const distance = getDistanceMeters(lastPointRef.current, newPoint)
        if (distance >= MIN_POINT_DISTANCE) {
          setCreationPoints((prev) => [...prev, newPoint])
          lastPointRef.current = newPoint
        }
      }
    },
    [isDrawing, viewMode, inputMode, getDistanceMeters, MIN_POINT_DISTANCE]
  )

  // Touch event handlers
  const handleTouchDrawStart = useCallback(
    (event: MapTouchEvent) => {
      if (viewMode !== "creation" || inputMode !== "draw") {
        return
      }

      event.preventDefault()
      setIsDrawing(true)
      const point: [number, number] = [event.lngLat.lng, event.lngLat.lat]
      setCreationPoints([point])
      lastPointRef.current = point
      setValidationError(null)

      if (mapRef.current) {
        mapRef.current.getMap().dragPan.disable()
      }
    },
    [viewMode, inputMode]
  )

  const handleTouchDrawMove = useCallback(
    (event: MapTouchEvent) => {
      if (!isDrawing || viewMode !== "creation" || inputMode !== "draw") {
        return
      }

      const newPoint: [number, number] = [event.lngLat.lng, event.lngLat.lat]

      if (lastPointRef.current) {
        const distance = getDistanceMeters(lastPointRef.current, newPoint)
        if (distance >= MIN_POINT_DISTANCE) {
          setCreationPoints((prev) => [...prev, newPoint])
          lastPointRef.current = newPoint
        }
      }
    },
    [isDrawing, viewMode, inputMode, getDistanceMeters, MIN_POINT_DISTANCE]
  )

  // Handle mode toggle
  const handleModeToggle = useCallback((mode: InputMode) => {
    if (inputMode === mode) return
    setInputMode(mode)
    setIsDrawing(false)
    lastPointRef.current = null
    handleResetRoutePoints()
  }, [inputMode, handleResetRoutePoints])

  // Handle drawing end when touch/mouse leaves the map or ends outside
  const finishDrawing = useCallback(() => {
    if (!isDrawing) return

    setIsDrawing(false)
    lastPointRef.current = null

    if (mapRef.current) {
      mapRef.current.getMap().dragPan.enable()
    }

    setCreationPoints((prev) => {
      if (prev.length < 2) {
        setValidationError("もう少し長くなぞってください")
        return prev
      }
      return simplifyRoute(prev)
    })
  }, [isDrawing, simplifyRoute])

  // Listen for touch/mouse end events at document level to handle
  // cases where the user's finger leaves the map area
  useEffect(() => {
    if (!isDrawing) return

    const handleGlobalEnd = () => {
      finishDrawing()
    }

    // Prevent page scroll while drawing
    const preventScroll = (e: TouchEvent) => {
      if (isDrawing) {
        e.preventDefault()
      }
    }

    document.addEventListener("mouseup", handleGlobalEnd)
    document.addEventListener("touchend", handleGlobalEnd)
    document.addEventListener("touchcancel", handleGlobalEnd)
    document.addEventListener("touchmove", preventScroll, { passive: false })

    return () => {
      document.removeEventListener("mouseup", handleGlobalEnd)
      document.removeEventListener("touchend", handleGlobalEnd)
      document.removeEventListener("touchcancel", handleGlobalEnd)
      document.removeEventListener("touchmove", preventScroll)
    }
  }, [isDrawing, finishDrawing])

  const hasLine = isUsableRouteLine({ type: "LineString", coordinates: creationPoints })
  const lineConfirmed = hasLine && creationPoints === confirmedLine
  const linePending = isLoadingRoute || isDrawing || !hasLine
  const creationHint = isLoadingRoute ? "徒歩ルートを検索中です。"
    : isDrawing ? "指を離すと線を確認できます。"
    : inputMode === "route" && !startPoint ? "開始地点を住所検索か地図のタップで選んでください。"
    : inputMode === "route" && !endPoint ? "終了地点を選んでください。"
    : inputMode === "route" && !hasLine ? "「ポイントを戻す」で終了地点を選び直してください。"
    : creationPoints.length < 2 ? "始点と終点を含む2点以上を指定してください。"
    : !hasLine ? "始点とは別の場所に点を置いてください。"
    : !lineConfirmed ? "線を確認してチェックを入れてください。"
    : !routeName.trim() ? "ルート名を入力してください。"
    : null

  const validateForm = useCallback((): boolean => {
    if (!routeName.trim()) {
      setValidationError("ルート名を入力してください")
      return false
    }
    if (routeName.length > 100) {
      setValidationError("ルート名は100文字以内で入力してください")
      return false
    }
    if (viewMode === "creation" && creationHint) return false
    setValidationError(null)
    return true
  }, [routeName, viewMode, creationHint])

  const handleSaveRoute = useCallback(async () => {
    if (isSaving || !validateForm()) {
      return
    }

    const childFields = buildRouteChildFields(childName)

    if (viewMode === "creation") {
      const [startLng, startLat] = creationPoints[0]!
      const [endLng, endLat] = creationPoints[creationPoints.length - 1]!
      const input: CreateRouteInput = {
        ...walkingMetrics,
        name: routeName.trim(),
        description: routeDescription.trim() || undefined,
        ...childFields,
        start_lat: startLat,
        start_lng: startLng,
        end_lat: endLat,
        end_lng: endLng,
        start_address: startAddressLabel || formatPointLabel(creationPoints[0]!),
        end_address:
          endAddressLabel || formatPointLabel(creationPoints[creationPoints.length - 1]!),
        route_geometry:
          creationPoints.length >= 2
            ? {
                type: "LineString",
                coordinates: creationPoints,
              }
            : undefined,
      }

      setIsSaving(true)
      try {
        if (await addRoute(input)) {
          resetFormState()
          setViewMode("list")
        }
      } finally {
        setIsSaving(false)
      }
    } else if (viewMode === "edit" && editingRoute) {
      const input: UpdateRouteInput = {
        name: routeName.trim(),
        description: routeDescription.trim() || undefined,
        ...childFields,
      }

      const success = await updateRoute(editingRoute.id, input)
      if (success) {
        resetFormState()
        setViewMode("list")
      }
    }
  }, [
    validateForm,
    isSaving,
    walkingMetrics,
    viewMode,
    routeName,
    routeDescription,
    childName,
    creationPoints,
    startAddressLabel,
    endAddressLabel,
    editingRoute,
    addRoute,
    updateRoute,
    buildRouteChildFields,
    resetFormState,
    formatPointLabel,
  ])

  const handleConfirmDelete = useCallback(async () => {
    if (routeToDelete) {
      const success = await deleteRoute(routeToDelete.id)
      if (success) {
        setRouteToDelete(null)
      }
    }
  }, [routeToDelete, deleteRoute])

  const handleCancelDelete = useCallback(() => {
    setRouteToDelete(null)
  }, [])

  // 一覧をまだ一度も取れていないときだけスケルトンにする。
  // 取り直し中（ルートの追加・編集のあとなど）は、表示中の一覧をそのまま残す。
  if (viewMode === "list" && isLoading && routes.length === 0) {
    return <RouteListSkeleton />
  }

  // Error state
  if (viewMode === "list" && error && routes.length === 0) {
    return (
      <div data-testid="route-manager" className="space-y-4">
        <div
          data-testid="route-manager-error"
          className="flex flex-col items-center justify-center p-8 text-center"
        >
          <AlertCircle className="h-12 w-12 text-destructive mb-4" />
          <p className="text-destructive mb-4">{error}</p>
          <Button
            data-testid="retry-button"
            variant="outline"
            onClick={refreshRoutes}
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            再試行
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div data-testid="route-manager" className="min-w-0 space-y-4">
      {viewMode === "list" && (
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <RouteIcon className="h-5 w-5" />
            通学路一覧
          </h2>
          <Button
            data-testid="add-route-button"
            onClick={handleAddRouteClick}
            size="sm"
          >
            <Plus className="h-4 w-4 mr-2" />
            ルート追加
          </Button>
        </div>
      )}

      {viewMode === "list" && error && routes.length > 0 && (
        <div
          data-testid="route-manager-inline-error"
          className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </div>
      )}

      {/* Creation Panel */}
      {viewMode === "creation" && (
        <Card data-testid="route-creation-panel" className="p-4 sm:p-6">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">新しいルートを作成</CardTitle>
            <p className="text-sm font-bold text-emerald-800">始点・終点 → 線の確認 → 名前 → 保存</p>
          </CardHeader>
          <fieldset disabled={isSaving} className="min-w-0 space-y-4">
            {/* Input Mode Toggle */}
            <div className="space-y-2">
              <h3 className="font-bold">1. 始点と終点を決める</h3>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="入力方法">
                <Button
                  data-testid="route-mode-button"
                  variant={inputMode === "route" ? "default" : "outline"}
                  size="sm"
                  onClick={() => handleModeToggle("route")}
                  aria-pressed={inputMode === "route"}
                  className="h-auto min-h-12 min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 sm:flex-row"
                >
                  <Navigation className="h-4 w-4" />
                  自動ルート
                </Button>
                <Button
                  data-testid="draw-mode-button"
                  variant={inputMode === "draw" ? "default" : "outline"}
                  size="sm"
                  onClick={() => handleModeToggle("draw")}
                  aria-pressed={inputMode === "draw"}
                  className="h-auto min-h-12 min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 sm:flex-row"
                >
                  <Pencil className="h-4 w-4" />
                  なぞって描画
                </Button>
                <Button
                  data-testid="click-mode-button"
                  variant={inputMode === "click" ? "default" : "outline"}
                  size="sm"
                  onClick={() => handleModeToggle("click")}
                  aria-pressed={inputMode === "click"}
                  className="h-auto min-h-12 min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 sm:flex-row"
                >
                  <MousePointerClick className="h-4 w-4" />
                  クリック追加
                </Button>
              </div>
            </div>

            <p className="text-sm text-muted-foreground">
              {inputMode === "route"
                ? "住所検索または地図タップで開始地点と終了地点を決めると、自動で通学路を作成できます"
                : inputMode === "draw"
                  ? "地図上で通学路をなぞって描画してください"
                  : "地図をクリック（または座標入力）してポイントを追加してください"}
            </p>

            {/* Route mode: show start/end points status */}
            {inputMode === "route" && (
              <div className="space-y-2 rounded-md border p-3 bg-muted/50">
                <div ref={searchRef} className="space-y-2">
                  <label htmlFor="route-search" className="text-sm font-medium">学校名や住所から探す</label>
                  <form onSubmit={handleLocationSearch} className="relative">
                    <Input
                      type="text"
                      id="route-search"
                      placeholder="学校名や住所を検索"
                      value={searchQuery}
                      onChange={(e) => { setSearchQuery(e.target.value); setShowSearchResults(false) }}
                      disabled={Boolean(endPoint)}
                      className="pr-10"
                    />
                    <Button
                      type="submit"
                      aria-label="学校名や住所を検索する"
                      size="icon"
                      variant="ghost"
                      className="absolute right-1 top-1 h-8 w-8"
                      disabled={isSearching || Boolean(endPoint)}
                    >
                      {isSearching ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Search className="h-4 w-4" />
                      )}
                    </Button>
                  </form>
                  {showSearchResults && searchResults.length > 0 && (
                    <Card className="max-h-48 overflow-auto border bg-background p-1 shadow-sm">
                      <ul className="py-1">
                        {searchResults.map((result) => (
                          <li key={result.id}>
                            <button type="button" className="flex min-h-11 w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-muted [overflow-wrap:anywhere]"
                              onClick={() => handleSearchResultClick(result)}>
                              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                              {result.place_name}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}
                  {showSearchResults && searchResults.length === 0 && !isSearching && searchQuery && (
                    <Card className="border bg-background shadow-sm">
                      <div className="px-3 py-2 text-sm text-muted-foreground">
                        {searchError ? "検索できませんでした。通信を確認してもう一度お試しください。" : "検索結果が見つかりませんでした"}
                      </div>
                    </Card>
                  )}
                  <p className="text-xs font-medium text-muted-foreground">
                    {!startPoint ? "まず開始地点を選びます。" : !endPoint ? "次に終了地点を選びます。" : "下の地図で通る道を確認してください。"}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <MapPin className="h-4 w-4 text-green-600" />
                  <span>開始地点：</span>
                  {startPoint ? (
                    <span
                      data-testid="route-start-summary"
                      className="min-w-0 flex-1 text-emerald-800 [overflow-wrap:anywhere]"
                    >
                      {startAddressLabel || formatPointLabel(startPoint)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">住所検索か地図で設定</span>
                  )}
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <MapPin className="h-4 w-4 text-red-600" />
                  <span>終了地点：</span>
                  {endPoint ? (
                    <span
                      data-testid="route-end-summary"
                      className="min-w-0 flex-1 text-red-700 [overflow-wrap:anywhere]"
                    >
                      {endAddressLabel || formatPointLabel(endPoint)}
                    </span>
                  ) : startPoint ? (
                    <span className="text-muted-foreground">住所検索か地図で設定</span>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </div>
                {isLoadingRoute && (
                  <div className="flex items-center gap-2 text-sm text-blue-600">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    ルートを検索中...
                  </div>
                )}
                {(startPoint || endPoint) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleResetRoutePoints}
                    className="mt-2"
                  >
                    <Undo2 className="h-4 w-4 mr-2" />
                    地点をリセット
                  </Button>
                )}
              </div>
            )}

            {inputMode === "click" && (
              <div className="space-y-2">
                <label className="text-sm font-medium">ポイント追加</label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    data-testid="route-point-lat-input"
                    value={pointLat}
                    onChange={(e) => setPointLat(e.target.value)}
                    placeholder="緯度" aria-label="緯度" inputMode="decimal"
                  />
                  <Input
                    data-testid="route-point-lng-input"
                    value={pointLng}
                    onChange={(e) => setPointLng(e.target.value)}
                    placeholder="経度" aria-label="経度" inputMode="decimal"
                  />
                  <Button
                    data-testid="add-point-button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddPoint}
                  >
                    追加
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  例: 35.6895, 139.6917
                </p>
              </div>
            )}

            {validationError && <p role="alert" className="text-sm font-semibold text-destructive">{validationError}</p>}
            {renderRouteMap()}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                data-testid="undo-point-button"
                variant="outline"
                size="sm"
                onClick={handleUndoPoint}
                disabled={creationPoints.length === 0}
              >
                <Undo2 className="h-4 w-4 mr-2" />
                ポイントを戻す
              </Button>
              <span className="text-sm text-muted-foreground">
                {creationPoints.length} ポイント
              </span>
            </div>

            <div className="space-y-2">
              <h3 className="font-bold">2. 道すじの線を確認する</h3>
              {hasLine && inputMode === "route" && (
                <p className="text-sm">
                  徒歩の目安　{formatRouteDistance(walkingMetrics.distance_meters ?? null)}・{formatRouteTime(walkingMetrics.estimated_time_minutes ?? null)}
                </p>
              )}
              <label className="flex min-h-12 items-center gap-3 rounded-xl border bg-emerald-50 p-3 text-sm font-semibold text-emerald-950">
                <input type="checkbox" data-testid="route-line-confirm" className="h-5 w-5 shrink-0 accent-emerald-700"
                  checked={lineConfirmed} disabled={linePending}
                  onChange={event => setConfirmedLine(event.target.checked ? creationPoints : null)} />
                通る道と線が合っていることを確認しました
              </label>
            </div>
            <fieldset disabled={!lineConfirmed} className="min-w-0 space-y-3">
              <legend className="font-bold">3. 名前をつける</legend>
              <RouteFormFields
                routeName={routeName}
                routeDescription={routeDescription}
                childName={childName}
                childNicknameOptions={childNicknameOptions}
                validationError={null}
                error={error}
                onRouteNameChange={setRouteName}
                onRouteDescriptionChange={setRouteDescription}
                onChildNameChange={setChildName}
              />
            </fieldset>
            <p role="status" id="route-progress" data-testid="route-progress"
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${creationHint ? "bg-amber-50 text-amber-950" : "bg-emerald-50 text-emerald-900"}`}>
              {creationHint ? `未完成 · ${creationHint}` : isSaving ? "保存中…" : "4. 内容を確認して保存してください。"}
            </p>
            <RouteFormActions
              onCancel={handleCancelClick}
              onSave={handleSaveRoute}
              disabled={Boolean(creationHint) || isSaving}
              hintId="route-progress"
            />
          </fieldset>
        </Card>
      )}

      {/* Edit Panel */}
      {viewMode === "edit" && editingRoute && (
        <Card data-testid="route-edit-panel">
          <CardHeader>
            <CardTitle className="text-base">ルートを編集</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <RouteFormFields
              routeName={routeName}
              routeDescription={routeDescription}
              childName={childName}
              childNicknameOptions={childNicknameOptions}
              validationError={validationError}
              error={error}
              onRouteNameChange={setRouteName}
              onRouteDescriptionChange={setRouteDescription}
              onChildNameChange={setChildName}
            />

            <RouteFormActions
              onCancel={handleCancelClick}
              onSave={handleSaveRoute}
            />
          </CardContent>
        </Card>
      )}

      {/* Route List */}
      {viewMode === "list" && (
        <>
          {routes.length === 0 ? (
            <div
              data-testid="route-manager-empty"
              className="flex flex-col items-center justify-center p-8 text-center border rounded-lg border-dashed"
            >
              <MapIcon className="h-12 w-12 text-muted-foreground mb-4" />
              <p className="text-muted-foreground mb-2">
                まだ通学路が登録されていません
              </p>
              <p className="text-sm text-muted-foreground">
                「ルート追加」ボタンから新しいルートを作成しましょう
              </p>
            </div>
          ) : (
            <div data-testid="route-list" className="space-y-3">
              <ChildSelector
                options={childProfiles}
                selectedChildId={selectedChildId}
                onSelectChild={setSelectedChildId}
              />
              {routes.length > 1 && (
                <div
                  className="space-y-2 rounded-[16px] border px-4 py-3 text-sm font-bold"
                  style={{ borderColor: "rgba(67,57,43,.1)", background: "#FFFDF7", color: "#746855" }}
                >
                  <p>「くらべる」で2〜{COMPARISON_LIMIT}本を選ぶと、距離・所要時間・危険箇所を見比べられます。</p>
                  {comparisonRoutes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span aria-live="polite">選択中 {comparisonRoutes.length}/{COMPARISON_LIMIT}本</span>
                      {comparisonRoutes.map(route => (
                        <button key={route.id} type="button"
                          aria-label={`${route.name}を比較から外す`}
                          className="max-w-full rounded-xl bg-sky-100 px-3 py-2 text-left text-sky-900 [overflow-wrap:anywhere]"
                          onClick={() => handleToggleCompareRoute(route)}>
                          {route.name} <span aria-hidden="true">×</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {comparisonRoutes.length >= 2 && (
                <RouteComparisonTable
                  routes={comparisonRoutes}
                  counts={routeDangerCounts}
                  isLoading={isRouteDangerCountsLoading}
                  resultRef={comparisonRef}
                />
              )}
              {filteredRoutes.map((route) => (
                <RouteCard
                  key={route.id}
                  route={route}
                  isSelected={selectedRouteId === route.id}
                  onClick={handleRouteClick}
                  onEdit={handleEditClick}
                  onDelete={handleDeleteClick}
                  onSetPrimary={handleSetPrimaryClick}
                  onGenerateReport={handleGenerateReportClick}
                  onShare={handleShareRoute}
                  showCompareToggle={routes.length > 1}
                  comparisonFull={comparisonRouteIds.length >= COMPARISON_LIMIT}
                  isComparisonSelected={comparisonRouteIds.includes(route.id)}
                  onToggleCompare={handleToggleCompareRoute}
                  dangerCount={routeDangerCounts[route.id]}
                  isDangerCountLoading={isRouteDangerCountsLoading}
                />
              ))}
              {filteredRoutes.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-sm text-slate-600">
                  選択した子どもに紐づく通学路はまだありません。
                </div>
              )}
            </div>
          )}
        </>
      )}

      {viewMode !== "creation" && renderRouteMap()}

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={routeToDelete !== null}
        onOpenChange={(open) => !open && handleCancelDelete()}
      >
        <DialogContent data-testid="delete-confirmation-dialog">
          <DialogHeader>
            <DialogTitle>ルートを削除</DialogTitle>
            <DialogDescription>
              「{routeToDelete?.name}」を削除してもよろしいですか？
              この操作は取り消せません。
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p className="text-sm text-destructive" data-testid="delete-error">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              data-testid="cancel-delete-button"
              variant="outline"
              onClick={handleCancelDelete}
            >
              キャンセル
            </Button>
            <Button
              data-testid="confirm-delete-button"
              variant="destructive"
              onClick={handleConfirmDelete}
            >
              削除する
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Danger Report Dialog */}
      {routeForReport && (
        <RouteDangerReportDialog
          open={routeForReport !== null}
          onClose={handleCloseReportDialog}
          route={routeForReport}
        />
      )}
    </div>
  )

  // 一覧・編集では最後に、作成中は始点と終点の直後に同じ地図を表示する。
  function renderRouteMap() {
    // 住所検索が地図の初期化より先に終わっても、確認する線を空白のままにしない。
    const showSketch = viewMode === "creation" && hasLine && inputMode === "route" && renderedLine !== creationPoints
    return (
      <div
        data-testid="route-map-container"
        className="relative h-64 w-full min-w-0 overflow-hidden rounded-xl bg-muted"
        inert={isSaving || undefined}
        style={{
          // Only disable touch actions while actively drawing
          touchAction: isDrawing ? "none" : "auto",
        }}
      >
        {mapToken && viewMode === "list" ? (
          filteredRoutes.some((route) => route.route_geometry) ? (
            // 一覧では登録ルート全体が見える読み取り専用マップ(日本語ラベル・自動フィット)
            <RouteOverviewMap
              routes={filteredRoutes.filter((route) => route.route_geometry)}
              mapToken={mapToken}
            />
          ) : (
            <div
              className="flex h-full flex-col items-center justify-center gap-2 border-2 border-dashed text-center"
              style={{
                borderColor: "rgba(67,57,43,.14)",
                background: "#F3EAD6",
                color: "#746855",
                borderRadius: 12,
              }}
            >
              <MapIcon className="h-8 w-8" aria-hidden="true" />
              <p className="text-sm font-bold">
                ルートをかくと、ここに 通学路のちずが ひろがります
              </p>
            </div>
          )
        ) : mapToken ? (
          <Map
            ref={mapRef}
            mapboxAccessToken={mapToken}
            mapStyle={DEFAULT_MAPBOX_STYLE}
            initialViewState={editorInitialViewState}
            onIdle={({ target }) => {
              // 住所検索の応答時点では地図が未初期化のことがある。線の準備後に一度だけ合わせる。
              if (!showSketch || !target.getLayer("route-line-layer")) return
              target.fitBounds(walkingLineBounds(creationPoints, startPoint, endPoint), { padding: 48, duration: 0, maxZoom: 17 })
              setRenderedLine(creationPoints)
            }}
            onClick={
              viewMode === "creation" && (inputMode === "click" || inputMode === "route")
                ? handleMapClick
                : undefined
            }
            onMouseDown={
              viewMode === "creation" && inputMode === "draw"
                ? handleDrawStart
                : undefined
            }
            onMouseMove={
              viewMode === "creation" && inputMode === "draw"
                ? handleDrawMove
                : undefined
            }
            onMouseUp={
              viewMode === "creation" && inputMode === "draw"
                ? finishDrawing
                : undefined
            }
            onTouchStart={
              viewMode === "creation" && inputMode === "draw"
                ? handleTouchDrawStart
                : undefined
            }
            onTouchMove={
              viewMode === "creation" && inputMode === "draw"
                ? handleTouchDrawMove
                : undefined
            }
            onTouchEnd={
              viewMode === "creation" && inputMode === "draw"
                ? finishDrawing
                : undefined
            }
            cursor={
              viewMode === "creation"
                ? inputMode === "draw"
                  ? isDrawing
                    ? "grabbing"
                    : "crosshair"
                  : "crosshair"
                : "grab"
            }
            attributionControl={false}
            style={{ width: "100%", height: "100%" }}
          >
            {creationPoints.length > 1 && (
              <Source id="route-line-source" type="geojson" data={lineGeoJson}>
                <Layer
                  id="route-line-layer"
                  type="line"
                  layout={{ "line-join": "round", "line-cap": "round" }}
                  paint={{
                    "line-color": isDrawing ? "#60a5fa" : "#2563eb",
                    "line-width": 4,
                  }}
                />
              </Source>
            )}
            {creationPoints.length > 0 && inputMode !== "route" && (
              <Source id="route-points-source" type="geojson" data={pointsGeoJson}>
                <Layer
                  id="route-points-layer"
                  type="circle"
                  paint={{
                    "circle-radius": inputMode === "draw" ? 4 : 6,
                    "circle-color": "#2563eb",
                    "circle-stroke-width": 2,
                    "circle-stroke-color": "#ffffff",
                  }}
                />
              </Source>
            )}
            {/* Start point marker */}
            {startPoint && inputMode === "route" && (
              <Source
                id="start-point-source"
                type="geojson"
                data={{
                  type: "FeatureCollection" as const,
                  features: [
                    {
                      type: "Feature" as const,
                      properties: {},
                      geometry: {
                        type: "Point" as const,
                        coordinates: startPoint,
                      },
                    },
                  ],
                }}
              >
                <Layer
                  id="start-point-layer"
                  type="circle"
                  paint={{
                    "circle-radius": 10,
                    "circle-color": "#22c55e",
                    "circle-stroke-width": 3,
                    "circle-stroke-color": "#ffffff",
                  }}
                />
              </Source>
            )}
            {/* End point marker */}
            {endPoint && inputMode === "route" && (
              <Source
                id="end-point-source"
                type="geojson"
                data={{
                  type: "FeatureCollection" as const,
                  features: [
                    {
                      type: "Feature" as const,
                      properties: {},
                      geometry: {
                        type: "Point" as const,
                        coordinates: endPoint,
                      },
                    },
                  ],
                }}
              >
                <Layer
                  id="end-point-layer"
                  type="circle"
                  paint={{
                    "circle-radius": 10,
                    "circle-color": "#ef4444",
                    "circle-stroke-width": 3,
                    "circle-stroke-color": "#ffffff",
                  }}
                />
              </Source>
            )}
          </Map>
        ) : viewMode === "creation" ? (
          <RouteLinePreview points={creationPoints} />
        ) : (
          <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
            <MapIcon className="h-5 w-5 mr-2" />
            マップを表示するにはトークンが必要です
          </div>
        )}
        {mapToken && showSketch && (
          <div className="pointer-events-none absolute inset-0 bg-muted">
            <RouteLinePreview points={creationPoints} />
          </div>
        )}
        {mapToken && viewMode === "creation" && !(inputMode === "route" && hasLine) && (
          <div className="pointer-events-none absolute bottom-9 left-3 rounded-md bg-white/95 px-3 py-1 text-xs font-bold shadow-sm">
            {inputMode === "route"
              ? isLoadingRoute
                ? "ルート検索中..."
                : !startPoint
                  ? "開始地点をタップ"
                  : !endPoint
                    ? "終了地点をタップ"
                    : "線を作成できません"
              : inputMode === "draw"
                ? isDrawing
                  ? "描画中..."
                  : "地図をなぞって通学路を描画"
                : "クリックでポイント追加"}
          </div>
        )}
        {/* Location Search Box(作成・編集時のみ。一覧の読み取り専用マップでは出さない) */}
        {mapToken && viewMode !== "list" && !(viewMode === "creation" && inputMode === "route") && (
          <div
            ref={searchRef}
            className="absolute right-3 top-3 z-10"
          >
            <form onSubmit={handleLocationSearch} className="relative">
              <Input
                type="text"
                placeholder="市町村を検索..." aria-label="市町村を検索"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-40 sm:w-48 pr-8 bg-white/95 text-sm h-8 shadow-sm"
              />
              <Button
                type="submit"
                aria-label="市町村を検索する"
                size="icon"
                variant="ghost"
                className="absolute right-0 top-0 h-8 w-8"
                disabled={isSearching}
              >
                {isSearching ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Search className="h-3 w-3" />
                )}
              </Button>
            </form>
            {showSearchResults && searchResults.length > 0 && (
              <Card className="absolute right-0 w-[min(16rem,calc(100vw-7rem))] mt-1 max-h-48 overflow-auto shadow-lg">
                <ul className="py-1">
                  {searchResults.map((result) => (
                    <li key={result.id}>
                            <button type="button" className="flex min-h-11 w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-muted [overflow-wrap:anywhere]"
                              onClick={() => handleSearchResultClick(result)}>
                              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                              {result.place_name}
                            </button>
                          </li>
                  ))}
                </ul>
              </Card>
            )}
            {showSearchResults && searchResults.length === 0 && !isSearching && searchQuery && (
              <Card className="absolute right-0 w-[min(16rem,calc(100vw-7rem))] mt-1 shadow-lg">
                <div className="px-3 py-2 text-sm text-muted-foreground">
                  {searchError ? "検索できませんでした。通信を確認してもう一度お試しください。" : "検索結果が見つかりませんでした"}
                </div>
              </Card>
            )}
          </div>
        )}
      </div>
    )
  }
}
