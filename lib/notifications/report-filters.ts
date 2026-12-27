/** 危険報告の近傍通知だけに使用する。照合した通学路IDはプッシュ本文に含めない。 */
export const REPORT_TYPES = ["traffic", "construction", "crime", "suspicious", "disaster", "other"] as const
export type ReportType = (typeof REPORT_TYPES)[number]
export const REPORT_PERIODS = ["all", "morning", "afternoon", "school", "daytime"] as const
export type ReportPeriod = (typeof REPORT_PERIODS)[number]

export interface ReportFilter {
  routeIds?: string[]
  types?: ReportType[]
  period?: ReportPeriod
}

export interface NearbyReport {
  dangerType: string
  /** 学区単位の配信では空配列。 */
  routeIds: readonly string[]
}

export function matchesReportFilter(filter: ReportFilter | undefined, report: NearbyReport, now = new Date()) {
  if (!filter) return true
  if (filter.routeIds && !filter.routeIds.some(id => report.routeIds.includes(id))) return false
  const type = REPORT_TYPES.find(key => key === report.dangerType) ?? "other"
  if (filter.types && !filter.types.includes(type)) return false

  const hour = (now.getUTCHours() + 9) % 24
  const morning = hour >= 6 && hour < 9
  const afternoon = hour >= 13 && hour < 18
  switch (filter.period) {
    case "morning": return morning
    case "afternoon": return afternoon
    case "school": return morning || afternoon
    case "daytime": return hour >= 6 && hour < 20
    case undefined:
    case "all": return true
    default: return false
  }
}
