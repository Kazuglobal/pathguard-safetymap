import type { Database } from "./database.types"

export type LocationSelectionSource = "manual" | "center" | "gps" | null

export interface DangerReport {
  id: string
  user_id: string
  title: string
  description: string | null
  latitude: number
  longitude: number
  danger_type: string
  danger_level: number
  status: string
  image_url: string | null
  processed_image_url: string | null
  processed_image_urls: string[] | null
  prefecture: string | null
  prefecture_code: number | null
  city: string | null
  municipality_code: string | null
  town: string | null
  postal_code: string | null
  geocode_source: Database["public"]["Enums"]["geocode_provider"] | null
  geocoded_at: string | null
  geocode_confidence: number | null
  address_hash: string | null
  created_at: string | null
  updated_at: string | null
  learning_summary?: string | null
  learning_checkpoints?: string[] | null
  attention_tags?: string[] | null
  // 不審者アラート（danger_type='suspicious'）の危険エリア円の半径（メートル）。null は未指定＝既定300m。
  alert_radius_m?: number | null
  // AI一次審査の結果
  ai_moderation_status?: string | null
  ai_moderation_reason?: string | null
  ai_moderation_checked_at?: string | null
  ai_moderation_score?: number | null
}

export interface FilterOptions {
  dangerType: string
  dangerLevel: string
  dateRange: string
}

/**
 * User Route Types - Phase 2.1: School Route Management
 */
export interface UserRoute {
  id: string
  user_id: string
  name: string
  description: string | null
  child_id: string | null
  child_name: string | null
  start_lat: number
  start_lng: number
  end_lat: number
  end_lng: number
  start_address: string
  end_address: string
  route_geometry: GeoJSON.LineString | null
  /** 端末内にのみ残る線とサーバーで近傍通知に使える線を区別する。 */
  notification_line_available?: boolean
  distance_meters: number | null
  estimated_time_minutes: number | null
  is_favorite: boolean
  created_at: string
  updated_at: string
}

export interface CreateRouteInput {
  name: string
  distance_meters?: number
  estimated_time_minutes?: number
  description?: string
  child_id?: string | null
  child_name?: string | null
  start_lat: number
  start_lng: number
  end_lat: number
  end_lng: number
  start_address: string
  end_address: string
  route_geometry?: GeoJSON.LineString
}

export interface UpdateRouteInput {
  name?: string
  description?: string
  child_id?: string | null
  child_name?: string | null
  start_lat?: number
  start_lng?: number
  end_lat?: number
  end_lng?: number
  start_address?: string
  end_address?: string
  route_geometry?: GeoJSON.LineString
  is_favorite?: boolean
}

export interface RouteSharePayload {
  routeId: string
  title: string
  text: string
  updatedAtLabel: string
}

export interface RouteChildProfile {
  id: string
  label: string
  routeCount: number
}

/**
 * Route Danger Report Types
 */
export interface RouteDangerReport {
  route: UserRoute
  dangers: DangerReport[]
  bufferMeters: number
  generatedAt: string
  summary: RouteDangerSummary
  selectedImageUrls?: Record<string, string>
  // 学校・地域共有用サマリーページ(写真・詳細説明なし)を末尾に含めるか
  includeSchoolSummary?: boolean
  // DB保存済みの公開URL文字列 → 表示用の署名URL。danger-reports バケットは
  // 非公開化済みのため、生成前に署名URLへ差し替えたものを渡す(未指定なら
  // 保存済みURLのまま＝読込失敗時はプレースホルダ表示にフォールバック)。
  signedImageUrls?: Record<string, string>
}

export interface RouteDangerSummary {
  totalDangers: number
  /** 画面に出す種類の名前(「交通」など)ごとの件数 */
  byType: Record<string, number>
  byLevel: Record<number, number>
}

export type ReportExportFormat = 'pdf' | 'png' | 'jpeg'

export type HazardType = "flood" | "tsunami"

export type HazardAreaContext =
  | "residential-school-route"
  | "riverside"
  | "coastal"

export function isHazardAreaContext(value: unknown): value is HazardAreaContext {
  return (
    value === "residential-school-route" ||
    value === "riverside" ||
    value === "coastal"
  )
}

export interface HazardScenarioOption {
  key: string
  label: string
  description: string
  hazardTypes: HazardType[]
  allowedAreaContexts: HazardAreaContext[]
}

export interface RouteHazardMarker {
  id: string
  route_id?: string
  hazard_type: HazardType
  source_layer?: string | null
  risk_level: number
  depth_min_m: number | null
  depth_max_m: number | null
  depth_label: string
  area_context: HazardAreaContext
  area_label: string
  title: string
  summary: string
  explanation: string
  evacuation_points: string[]
  coordinates: [number, number]
  scenario_options: HazardScenarioOption[]
  scenario_key: string
}

export interface HazardImageResult {
  imageUrl: string
  prompt: string
  cached: boolean
  generatedAt: string
  scenarioKey: string
}
