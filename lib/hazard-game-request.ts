import { z } from "zod"
import type { UserMarker } from "@/lib/hazard-game-types"
import { parseImageDataUrl, readImageHeader } from "@/lib/vision/image-size"

export const MAX_HAZARD_ANALYSIS_BODY_BYTES = 12 * 1024 * 1024

export function parseHazardImage(input: unknown): string | null {
  if (typeof input !== "string" || !input) return null
  const declaredImage = input.startsWith("data:") ? parseImageDataUrl(input) : undefined
  if (declaredImage === null) return null

  const base64 = declaredImage?.base64 ?? input
  const remainder = base64.length % 4
  if (!/^[A-Za-z0-9+/]+={0,2}(?![\s\S])/.test(base64) || remainder === 1 || (base64.endsWith("=") && remainder !== 0)) {
    return null
  }

  const header = readImageHeader(base64)
  if (!header || (declaredImage && declaredImage.mediaType !== header.mediaType)) return null
  const paddedBase64 = remainder === 0 ? base64 : base64.padEnd(base64.length + 4 - remainder, "=")
  return `data:${header.mediaType};base64,${paddedBase64}`
}

const normalized = z.number().min(0).max(1)
const extent = normalized.gt(0)
const markerText = z.string().min(1).max(120).refine((text) => !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text))
const markerSchema = z.object({
  id: markerText.optional(),
  x: normalized,
  y: normalized,
  width: extent,
  height: extent,
  label: markerText.default("hazard"),
  category: z.enum(["hazard", "safety", "traffic", "obstruction", "unknown"]).default("hazard"),
  timestamp: z.number().nonnegative().optional(),
}).refine(({ x, y, width, height }) =>
  x + width <= 1 + Number.EPSILON && y + height <= 1 + Number.EPSILON,
)

const markerListSchema = z.array(markerSchema).max(20)
export const hazardPromptTypeSchema = z.enum(["default", "expert", "child"]).default("default")

export function parseHazardMarkers(input: unknown): UserMarker[] | null {
  const parsed = markerListSchema.safeParse(input)
  if (!parsed.success) return null
  return parsed.data.map((marker, index) => ({
    id: marker.id ?? `marker-${index + 1}`,
    x: marker.x,
    y: marker.y,
    width: marker.width,
    height: marker.height,
    label: marker.label,
    category: marker.category,
    timestamp: marker.timestamp ?? index + 1,
  }))
}
