// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { describe, expect, it, vi } from "vitest"

import municipalities from "@/lib/geocoding/gsi-municipalities.json"
import {
  NATIONAL_HOURS,
  TOWN_PREFECTURES,
  TOWN_YEARS,
  accidentMapUrl,
  capitalOf,
  childHoursPercent,
  fetchPrefectureHours,
  hourName,
  hoursName,
  parsePrefectureHours,
  peakHours,
  sum,
  townView,
  type PrefectureHours,
} from "@/lib/lp-town"
import { ALL_PREFECTURES } from "@/lib/user-region"

const folder = path.join(process.cwd(), "public/data/lp/town-hours")
const read = (code: string): unknown => JSON.parse(readFileSync(path.join(folder, `${code}.json`), "utf8"))
const load = (code: string): PrefectureHours => parsePrefectureHours(code, read(code))
const townOf = (prefecture: PrefectureHours, name: string) => prefecture.towns.find((town) => town.name === name)!
const counts = (at: Record<number, number>) => Array.from({ length: 24 }, (_, hour) => at[hour] ?? 0)

describe("うちの町の件数(警察庁の本票から数えたもの)", () => {
  const all = TOWN_PREFECTURES.map(({ code }) => load(code))

  it("47都道府県がそろい、足すと全国の件数になる", () => {
    expect(TOWN_YEARS).toEqual({ first: 2019, last: 2025, count: 7 })
    expect(TOWN_PREFECTURES.map(({ name }) => name)).toEqual([...ALL_PREFECTURES])
    expect(readdirSync(folder).sort()).toEqual(TOWN_PREFECTURES.map(({ code }) => `${code}.json`))
    // 事故マップの公開データ(national-current-rule-v1-20261014)と突き合わせた全国の件数
    expect([sum(NATIONAL_HOURS.walk), sum(NATIONAL_HOURS.bike)]).toEqual([272311, 493439])
    for (const traveler of ["walk", "bike"] as const) {
      for (let hour = 0; hour < 24; hour += 1) {
        expect(all.reduce((total, prefecture) => total + prefecture[traveler][hour], 0)).toBe(NATIONAL_HOURS[traveler][hour])
      }
    }
  })

  it("市区町村を足すと都道府県の件数になる(番号の説明がない沖縄県の記録だけは、県にしか入らない)", () => {
    for (const prefecture of all) {
      const towns = prefecture.towns.reduce((total, town) => total + sum(town.walk), 0)
      const rest = sum(prefecture.walk) - towns
      if (prefecture.code === "47") expect(rest).toBeGreaterThan(0)
      else expect(rest, prefecture.name).toBe(0)
    }
  })

  it("市区町村の番号と名前が一覧と合い、浜松市は1つにまとまっている", () => {
    const names = municipalities as Record<string, string[]>
    for (const prefecture of all) {
      for (const town of prefecture.towns) expect([prefecture.name, town.name], town.code).toEqual(names[town.code])
    }
    const shizuoka = load("22").towns.filter((town) => town.name.startsWith("浜松市"))
    expect(shizuoka.map((town) => town.code)).toEqual(["22130"])
  })

  it("水戸市と町田市の件数が、別に数えた値と同じ", () => {
    expect(sum(townOf(load("08"), "水戸市").walk)).toBe(597)
    expect(sum(townOf(load("13"), "町田市").walk)).toBe(1181)
  })
})

describe("時刻の言い方", () => {
  it("1日を、家で使う言葉で言う", () => {
    expect([0, 4, 7, 12, 13, 15, 17, 20].map(hourName)).toEqual(["深夜0時台", "明け方4時台", "朝7時台", "昼12時台", "昼1時台", "午後3時台", "夕方5時台", "夜8時台"])
  })

  it("差がほとんどない時間は、いちばん多い時間としてまとめる", () => {
    expect(hoursName(peakHours(NATIONAL_HOURS.walk))).toBe("夕方5〜6時台")
    expect(hoursName(peakHours(counts({ 7: 10, 17: 10 })))).toBe("朝7時台と夕方5時台")
    expect(hoursName(peakHours(counts({ 7: 9, 17: 10 })))).toBe("夕方5時台")
    expect(hoursName(peakHours(counts({ 10: 5, 11: 5 })))).toBe("朝10時台と昼11時台")
    expect(hoursName(peakHours(counts({ 1: 5, 7: 5, 12: 5, 17: 5 })))).toBe("深夜1時台と朝7時台と昼12時台など")
    expect(peakHours(counts({}))).toEqual([])
  })

  it("子どもが外を歩くことの多い時間の割合を出す", () => {
    expect(childHoursPercent(NATIONAL_HOURS.walk)).toBe(47)
    expect(childHoursPercent(counts({ 7: 1, 18: 1, 12: 2 }))).toBe(50)
    expect(childHoursPercent(counts({}))).toBe(0)
  })
})

describe("見せる範囲", () => {
  const tokyo = load("13")

  it("町を選ぶとその町を、選ばなければ都道府県・全国を見せる", () => {
    expect(townView({ prefecture: "", town: "" }, null, "walk").place).toBe("全国")
    expect(townView({ prefecture: "13", town: "" }, null, "walk").place).toBe("全国")
    expect(townView({ prefecture: "13", town: "" }, tokyo, "walk").place).toBe("東京都")
    const machida = townView({ prefecture: "13", town: "13209" }, tokyo, "bike")
    expect([machida.place, sum(machida.counts), machida.small]).toEqual(["町田市", sum(townOf(tokyo, "町田市").bike), null])
  })

  it("件数が少ない町では、都道府県ぜんたいの時間を見せて、そう伝える", () => {
    const aomori = load("02")
    const takko = townOf(aomori, "田子町")
    expect(sum(takko.walk)).toBeLessThan(30)
    const view = townView({ prefecture: "02", town: takko.code }, aomori, "walk")
    expect([view.place, view.small]).toEqual(["青森県", { name: "田子町", total: sum(takko.walk) }])
    expect(view.table.walk).toEqual(aomori.walk)
  })

  it("別の県を読んでいる間は、前の県の町を混ぜない", () => {
    expect(townView({ prefecture: "27", town: "13209" }, tokyo, "walk").place).toBe("東京都")
  })
})

describe("事故マップへのリンクと位置", () => {
  it("選んだ町と移動のしかたで開く。番号が事故マップにない浜松市は、静岡県で開く", () => {
    expect(accidentMapUrl("13", "13209", "walk")).toBe("/accidents?prefecture=13&municipality=13209&participant=pedestrian")
    expect(accidentMapUrl("22", "22130", "bike")).toBe("/accidents?prefecture=22&participant=bicycle")
    expect(accidentMapUrl("", "", "walk")).toBe("/accidents?participant=pedestrian")
  })

  it("47都道府県の位置があり、選ぶ前は東京", () => {
    for (const { code } of TOWN_PREFECTURES) {
      const { latitude, longitude } = capitalOf(code)
      expect(latitude > 26 && latitude < 44 && longitude > 127 && longitude < 142, code).toBe(true)
    }
    expect(capitalOf("")).toEqual(capitalOf("13"))
  })
})

describe("読み込み", () => {
  it("形が違うファイルや、届かないときは例外にする", async () => {
    expect(() => parsePrefectureHours("13", { name: "東京都", walk: [1], bike: [], towns: [] })).toThrow()
    expect(() => parsePrefectureHours("13", null)).toThrow()
    expect(() => parsePrefectureHours("13", { name: "東京都", walk: counts({}), bike: counts({}), towns: [["13101", "千代田区", [], []]] })).toThrow()
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    await expect(fetchPrefectureHours("13")).rejects.toThrow("404")
    vi.unstubAllGlobals()
  })
})
