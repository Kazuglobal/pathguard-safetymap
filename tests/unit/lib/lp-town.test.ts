// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { describe, expect, it, vi } from "vitest"

import municipalities from "@/lib/geocoding/gsi-municipalities.json"
import {
  NATIONAL_HOURS,
  TOWN_PREFECTURES,
  TOWN_YEARS,
  MIN_CLAIM_COUNT,
  accidentMapPlace,
  accidentMapUrl,
  busiestPairs,
  capitalOf,
  childHoursPercent,
  countText,
  fetchPrefectureHours,
  higherHour,
  hourName,
  pairName,
  pairsName,
  parsePrefectureHours,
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

  it("いまの市区町村がすべて選べる。7年間に記録のない町も0件として入り、記録の対象でない北方領土の村は入らない", () => {
    const names = municipalities as Record<string, string[]>
    const listed = new Set(all.flatMap((prefecture) => prefecture.towns.map((town) => town.code)))
    expect(listed.size).toBe(1890)
    const missing = Object.keys(names).filter((code) => !listed.has(code))
    const wardCities = missing.filter((code) => Object.values(names).some(([, name]) => name !== names[code][1] && name.startsWith(names[code][1]) && name.endsWith("区")))
    expect(missing.filter((code) => !wardCities.includes(code)).sort()).toEqual(["01695", "01696", "01697", "01698", "01699", "01700", "04423", "22138", "22139", "22140"])
    const utashinai = townOf(all[0], "歌志内市")
    expect([sum(utashinai.walk), sum(utashinai.bike)]).toEqual([0, 0])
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

  it("いちばん多いのは、続いた2時間で言う(同点の時刻を並べない)", () => {
    expect(pairsName(busiestPairs(NATIONAL_HOURS.walk))).toBe("夕方5〜6時台")
    expect(pairsName(busiestPairs(NATIONAL_HOURS.bike))).toBe("朝7〜8時台")
    expect([9, 10, 12, 13, 15, 18, 22].map(pairName)).toEqual(["朝9〜10時台", "朝10〜昼11時台", "昼12〜1時台", "昼1〜午後2時台", "午後3〜夕方4時台", "夕方6〜夜7時台", "夜10〜11時台"])
  })

  it("差がはっきりしない時間は、片方だけを「いちばん」にせずに並べる", () => {
    // 100件と81件の差は、ばらつき(√181 = 13.5)より大きい。100件と90件の差は小さい
    expect(busiestPairs(counts({ 7: 50, 8: 50, 17: 41, 18: 40 }))).toEqual([7])
    expect(busiestPairs(counts({ 7: 45, 8: 45, 17: 50, 18: 50 }))).toEqual([17, 7])
    // 重なる時間(8〜9時台など)は、同じ山なので並べない
    expect(busiestPairs(counts({ 7: 50, 8: 60, 9: 50 }))).toEqual([7])
    const obihiro = townOf(load("01"), "帯広市").bike
    expect([obihiro[7] + obihiro[8], obihiro[16] + obihiro[17]]).toEqual([54, 54])
    expect(pairsName(busiestPairs(obihiro))).toBe("朝7〜8時台と夕方4〜5時台")
    expect(pairsName(busiestPairs(load("17").bike))).toContain("と")
    expect([higherHour(NATIONAL_HOURS.walk, 17), higherHour(counts({ 7: 3, 8: 2 }), 7)]).toEqual([18, 7])
  })

  it("件数は、見る人の言語によらず同じ区切りで書く", () => {
    expect([countText(26186), countText(0)]).toEqual(["26,186件", "0件"])
  })

  it("子どもが外を歩くことの多い時間の割合を出す", () => {
    expect(childHoursPercent(NATIONAL_HOURS.walk)).toBe(47)
    expect(childHoursPercent(counts({ 7: 1, 18: 1, 12: 2 }))).toBe(50)
    expect(childHoursPercent(counts({}))).toBe(0)
  })
})

describe("見せる範囲と、言ってよいこと", () => {
  const tokyo = load("13")
  const viewOf = (prefecture: PrefectureHours, name: string, traveler: "walk" | "bike" = "walk") =>
    townView({ prefecture: prefecture.code, town: townOf(prefecture, name).code }, prefecture, traveler)

  it("町を選ぶとその町を、選ばなければ都道府県・全国を見せる", () => {
    expect(townView({ prefecture: "", town: "" }, null, "walk").place).toBe("全国")
    expect(townView({ prefecture: "13", town: "" }, null, "walk").place).toBe("全国")
    expect(townView({ prefecture: "13", town: "" }, tokyo, "walk").claim.place).toBe("東京都")
    const machida = viewOf(tokyo, "町田市", "bike")
    expect([machida.place, machida.claim.place, sum(machida.counts), machida.aside]).toEqual(["町田市", "町田市", sum(townOf(tokyo, "町田市").bike), null])
  })

  it("200件に満たない町では、グラフは町のもの、「いちばん多い」は都道府県で言う", () => {
    const wakkanai = viewOf(load("01"), "稚内市")
    expect(sum(wakkanai.counts)).toBe(36)
    expect([wakkanai.place, wakkanai.claim.place, wakkanai.aside]).toEqual(["稚内市", "北海道", { name: "稚内市", total: 36, why: "few" }])
    expect(wakkanai.claim.starts).toEqual(busiestPairs(load("01").walk))
  })

  it("同じくらい多い時間が3つ以上並ぶ町では、その町の言葉で言わない", () => {
    const bunkyo = townOf(tokyo, "文京区")
    expect(sum(bunkyo.walk)).toBeGreaterThan(200)
    expect(busiestPairs(bunkyo.walk).length).toBeGreaterThan(2)
    const view = viewOf(tokyo, "文京区")
    expect([view.place, view.claim.place, view.aside?.why]).toEqual(["文京区", "東京都", "flat"])
  })

  it("30件に満たない町では、グラフも都道府県ぜんたいにする", () => {
    const aomori = load("02")
    const takko = viewOf(aomori, "田子町")
    expect([takko.place, takko.claim.place, takko.aside?.why]).toEqual(["青森県", "青森県", "tiny"])
    expect(takko.table.walk).toEqual(aomori.walk)
    expect(viewOf(load("01"), "歌志内市").aside).toEqual({ name: "歌志内市", total: 0, why: "tiny" })
  })

  it("どの町を選んでも、断定するのは件数が200件以上ある範囲だけで、並べるのは2つまで", () => {
    for (const { code } of TOWN_PREFECTURES) {
      const prefecture = load(code)
      for (const town of prefecture.towns) {
        for (const traveler of ["walk", "bike"] as const) {
          const { claim } = townView({ prefecture: code, town: town.code }, prefecture, traveler)
          expect(sum(claim.counts), `${town.name} ${traveler}`).toBeGreaterThanOrEqual(MIN_CLAIM_COUNT)
          expect(claim.starts.length, `${town.name} ${traveler}`).toBeLessThanOrEqual(2)
        }
      }
    }
  })

  it("別の県を読んでいる間は、前の県の町を混ぜない", () => {
    expect(townView({ prefecture: "27", town: "13209" }, tokyo, "walk").place).toBe("東京都")
  })
})

describe("事故マップへのリンクと位置", () => {
  it("選んだ町と移動のしかたで開く。区をまとめて数えている浜松市は、市ぜんたいで開く", () => {
    expect(accidentMapUrl("13", "13209", "walk")).toBe("/accidents?prefecture=13&municipality=13209&participant=pedestrian")
    expect(accidentMapUrl("22", "22130", "bike")).toBe("/accidents?prefecture=22&municipality=22130&participant=bicycle")
    expect(accidentMapUrl("", "", "walk")).toBe("/accidents?participant=pedestrian")
  })

  it("ボタンに出す場所の名前は、実際に開く場所と同じ", () => {
    expect(accidentMapPlace({ prefecture: "", town: "" }, null)).toBeNull()
    expect(accidentMapPlace({ prefecture: "13", town: "" }, load("13"))).toBe("東京都")
    expect(accidentMapPlace({ prefecture: "13", town: "13209" }, load("13"))).toBe("町田市")
    expect(accidentMapPlace({ prefecture: "13", town: "13209" }, null)).toBe("東京都")
    expect(accidentMapPlace({ prefecture: "22", town: "22130" }, load("22"))).toBe("浜松市")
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
