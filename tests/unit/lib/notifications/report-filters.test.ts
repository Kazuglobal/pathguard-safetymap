import { describe, it, expect } from "vitest"
import { matchesReportFilter } from "@/lib/notifications/report-filters"

const nearby = { dangerType: "traffic", routeIds: ["a", "b"] }

describe("危険レポートの受信条件", () => {
  it("既存の全件設定・学区判定を維持し、道すじを選択した時は該当する通学路だけに絞る", () => {
    const district = { ...nearby, routeIds: [] }
    expect(matchesReportFilter(undefined, nearby)).toBe(true)
    expect(matchesReportFilter({}, district)).toBe(true)
    expect(matchesReportFilter({ routeIds: ["b"] }, nearby)).toBe(true)
    expect(matchesReportFilter({ routeIds: ["c"] }, nearby)).toBe(false)
    expect(matchesReportFilter({ routeIds: ["b"] }, district)).toBe(false)
    expect(matchesReportFilter({ routeIds: ["b"], types: ["crime"] }, nearby)).toBe(false)
    expect(matchesReportFilter({ types: ["other"] }, { ...nearby, dangerType: "unknown" })).toBe(true)
  })

  it.each([
    ["05:59", false], ["06:00", true], ["08:59", true], ["09:00", false],
    ["12:59", false], ["13:00", true], ["17:59", true], ["18:00", false],
  ])("日本時間%sの登下校の配信境界", (time, allowed) => {
    expect(matchesReportFilter({ period: "school" }, nearby, new Date(`2026-12-28T${time}:00+09:00`))).toBe(allowed)
  })
})
