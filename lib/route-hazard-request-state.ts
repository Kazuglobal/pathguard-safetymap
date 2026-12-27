import type { HazardType, UserRoute } from "@/lib/types"
import { isUsableRouteLine } from "@/lib/coordinates"

type RouteHazardVisibility = Record<HazardType, boolean>

type RouteHazardRouteLike = Pick<UserRoute, "route_geometry"> | null

export function getRouteHazardRequestState(
  route: RouteHazardRouteLike,
  visibility: RouteHazardVisibility,
) {
  const hasRouteGeometry = isUsableRouteLine(route?.route_geometry)
  const hasVisibleLayer = visibility.flood || visibility.tsunami
  const shouldFetch = hasRouteGeometry && hasVisibleLayer

  return {
    shouldFetch,
    isLoading: shouldFetch,
  }
}
