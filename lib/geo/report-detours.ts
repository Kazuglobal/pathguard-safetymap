import { isUsableRouteLine, isValidCoordinates } from "@/lib/coordinates"
import { distanceMeters } from "@/lib/route-privacy"
import type { DangerReport, UserRoute } from "@/lib/types"
import { findDangersNearRoute } from "./route-danger-finder"

type ReportPoint = Pick<DangerReport, "latitude" | "longitude">

/** 登録済みの同じ通学区間だけを比較する。始終点は丸めて保存する場合があるので候補としてのみ扱う。 */
function sameJourney(from: UserRoute, to: UserRoute) {
  return from.id !== to.id && from.user_id === to.user_id && from.child_id === to.child_id &&
    distanceMeters([from.start_lng, from.start_lat], [to.start_lng, to.start_lat]) <= 200 &&
    distanceMeters([from.end_lng, from.end_lat], [to.end_lng, to.end_lat]) <= 200
}

function passesNear(route: UserRoute, report: ReportPoint, meters: number) {
  if (!isUsableRouteLine(route.route_geometry)) return null
  try {
    return findDangersNearRoute(route.route_geometry, [report], meters).length > 0
  } catch {
    return null
  }
}

export function findReportDetours(
  report: ReportPoint, selected: UserRoute | null, routes: UserRoute[], meters = 100
) {
  if (!selected || !isValidCoordinates(report.latitude, report.longitude) || passesNear(selected, report, meters) !== true) {
    return []
  }
  return routes.filter((route) => sameJourney(selected, route) && passesNear(route, report, meters) === false)
}
