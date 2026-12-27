import { describe, expect, it } from "vitest"

import {
  buildRouteSafetyEvidenceItems,
  buildRouteSafetySummary,
} from "@/lib/safety-scoring/route-safety-scorer"

describe("buildRouteSafetySummary", () => {
  it("道すじが無い・危険箇所を読み込めないときは、件数が0でも「安全」と言わない", () => {
    const summary = buildRouteSafetySummary({
      routeName: "いつもの通学路",
      routeHazards: [],
      routeDangers: [],
      unavailableDetail: "作った端末で確認してください。",
    })

    expect(summary).toMatchObject({ status: "caution", label: "判定できません", detail: "作った端末で確認してください。", score: null })
    expect(summary.headline).not.toContain("安全です")
  })

  it("浸水情報が欠けていても重大な危険報告は警告し、全体の点数は出さない", () => {
    const summary = buildRouteSafetySummary({
      routeDangers: [{ id: "r", danger_level: 3, danger_type: "交通危険", title: "交差点" }],
      unavailableDetail: "浸水の判定ができません。",
    })
    expect(summary).toMatchObject({
      status: "danger", label: "要確認", score: null,
      reasons: ["危険報告が1件あります"], detail: "浸水の判定ができません。",
    })
  })

  it("部分集計でも重大な浸水の警告を保ち、種類ごとの確認済みの件数を示す", () => {
    const summary = buildRouteSafetySummary({
      routeHazards: [
        { id: "a", hazard_type: "flood", risk_level: 4, title: "交差点", summary: "冠水" },
        { id: "b", hazard_type: "tsunami", risk_level: 1, title: "沿岸部", summary: "浸水" },
      ],
      unavailableDetail: "一部の地点だけを確認しました。",
    })
    expect(summary).toMatchObject({
      status: "danger", label: "要確認", score: null,
      detail: "一部の地点だけを確認しました。",
      reasons: ["洪水ハザードを1件確認", "津波ハザードを1件確認"],
    })
  })

  it("returns danger summary when high-risk hazards and severe danger reports exist", () => {
    const summary = buildRouteSafetySummary({
      routeName: "いつもの通学路",
      routeHazards: [
        {
          id: "hazard-1",
          hazard_type: "flood",
          risk_level: 4,
          title: "冠水しやすい交差点",
          summary: "大雨時に足元が見えづらくなります",
        },
      ],
      routeDangers: [
        {
          id: "danger-1",
          danger_level: 3,
          danger_type: "交通危険",
          title: "見通しの悪い交差点",
        },
      ],
    })

    expect(summary.status).toBe("danger")
    expect(summary.label).toBe("要確認")
    expect(summary.headline).toContain("いつもの通学路")
    expect(summary.reasons).toEqual(
      expect.arrayContaining(["洪水ハザードが1件あります", "危険報告が1件あります"]),
    )
  })

  it("reports zero findings without promising safety", () => {
    const summary = buildRouteSafetySummary({
      routeName: "公園までの道",
      routeHazards: [],
      routeDangers: [],
    })

    expect(summary.status).toBe("no_findings")
    expect(summary.label).toBe("該当なし")
    expect(summary.headline).not.toContain("安全")
    expect(summary.detail).toContain("安全を保証")
  })

  it("returns loading summary while evaluation is in progress", () => {
    const summary = buildRouteSafetySummary({
      routeName: "見守りルート",
      routeHazards: [],
      routeDangers: [],
      isLoading: true,
    })

    expect(summary.status).toBe("loading")
    expect(summary.label).toBe("判定中")
  })

  it("builds evidence items with reason, source, and updated time", () => {
    const evidenceItems = buildRouteSafetyEvidenceItems({
      routeHazards: [
        {
          id: "hazard-1",
          hazard_type: "flood",
          risk_level: 4,
          title: "冠水しやすい交差点",
          summary: "大雨時に足元が見えづらくなります",
        },
      ],
      routeDangers: [
        {
          id: "danger-1",
          danger_level: 3,
          danger_type: "交通危険",
          title: "見通しの悪い交差点",
          description: "右折車が見えにくい",
          updated_at: "2026-03-14T08:30:00.000Z",
          created_at: "2026-03-14T08:00:00.000Z",
        },
      ],
      hazardFetchedAt: "2026-03-14T09:30:00.000Z",
    })

    expect(evidenceItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: "冠水しやすい交差点",
          reason: "大雨時に足元が見えづらくなります",
          source: "洪水浸水想定区域",
          updatedLabel: "2026-03-14 09:30",
        }),
        expect.objectContaining({
          title: "見通しの悪い交差点",
          reason: "右折車が見えにくい",
          source: "保護者の危険報告",
          updatedLabel: "2026-03-14 08:30",
        }),
      ]),
    )
  })
})
