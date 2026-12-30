import { createHash } from "crypto"
import fs from "fs"
import path from "path"
import { describe, expect, it } from "vitest"
import { getAllNewsItems, getLatestNews, NEWS_ITEMS } from "@/lib/school-route-news"
import { getLandingNewsPreview } from "@/lib/landing-news-preview"
import { ALL_PREFECTURES, NATIONWIDE } from "@/lib/user-region"

const ROOT = process.cwd()

describe("school route news release readiness regressions", () => {
  it("keeps the newest editorial items at the top of the school-route-news feed", () => {
    const allNewsItems = getAllNewsItems()
    const latestNews = getLatestNews(5)

    const latestSlugs = latestNews.map((item) => item.slug)
    expect(latestSlugs).toHaveLength(5)
    expect(latestSlugs).toEqual([
      "saga-nabeshima-kounohigashi-two-cases-20261229",
      "satte-naka-candy-voice-call-clothes-grabbed-20261228",
      "nagano-schoolway-safety-progress-r7-20261113",
      "mlit-winter-schoolway-snow-removal-16districts-20261125",
      "kumamoto-kita-tatsudajinnai-shoulder-touched-girl-20261221",
    ])
    expect(allNewsItems.map((item) => item.slug)).toEqual(expect.arrayContaining([
      "saga-nabeshima-kounohigashi-two-cases-20261229",
      "satte-naka-candy-voice-call-clothes-grabbed-20261228",
      "nagano-schoolway-safety-progress-r7-20261113",
      "mlit-winter-schoolway-snow-removal-16districts-20261125",
      "kumamoto-kita-tatsudajinnai-shoulder-touched-girl-20261221",
      "usa-sada-last-santa-30years-watch-20261221",
      "sendai-schoolway-joint-inspection-r8-20261218",
      "iwate-crosswalk-stop-crackdown-20261223",
      "higashine-kanisawa-carry-your-bag-followed-20261222",
      "koshigaya-gamoakanecho-neck-pushed-girl-20261222",
      "kagoshima-ono-narrow-road-highschool-bicycle-20261222",
      "mifune-ozaka-push-button-signal-20261221",
      "minokamo-nakatomi-crosswalk-hitandrun-girl-20261218",
      "kyoto-kinkaku-heian-mounted-police-watch-20261217",
      "shimizu-mikage-new-crosswalk-20261207",
      "matsumoto-satoyamabe-hitandrun-highschool-girl-20261215",
      "inawashiro-misato-schoolbus-roadside-departure-20261218",
      "nagai-narita-juice-voice-calls-20261218",
      "katsushika-nishimizumoto-followed-girl-20261218",
      "tokoname-centrair-winter-watch-call-20261218",
      "matsue-schoolway-sidewalk-snow-removal-agreement-20261218",
      "oita-kanonishi-pedestrian-separated-signal-request-20261216",
    ]))
    expect(allNewsItems.map((item) => item.slug)).toEqual(expect.arrayContaining([
      "hamamatsu-johoku-group-commute-hitandrun-arrest-20261217",
      "kagoshima-ishidani-crosswalk-juniorhigh-girl-20261218",
      "setagaya-matsubara-touched-on-way-home-20261218",
      "saijo-kitagawa-wild-boar-group-commute-girl-20261217",
      "tokorozawa-matsugo-airgun-pellets-boys-20261216",
      "omuta-tenryomachi-get-in-the-car-voice-call-20261215",
      "yamagata-hanadate-bear-escort-group-commute-20261214",
      "aomori-shinjo-station-passage-schoolway-20261217",
      "hiroshima-higashi-ushitaakari-follow-voice-call-20261207",
      "matsubara-mimamoritai-thanks-20261209",
      "kawaguchi-angyohara-get-in-the-car-voice-call-20261211",
      "yamaga-kikuka-line-request-voice-call-20261211",
      "hiroshima-saeki-tsuboi-bike-voice-call-20261210",
      "imabari-asakura-children-propose-schoolway-20261211",
      "konan-kodomo110-ie-drill-20261208",
      "kagoshima-ishidani-aira-crosswalk-two-children-20261211",
      "sumida-kotobashi-place-to-ask-voice-call-20261208",
      "sanjo-tsurata-come-over-here-voice-call-20261204",
      "kamaishi-schoolway-joint-inspection-result-20261201",
      "yamaguchi-year-end-traffic-safety-start-20261210",
      "sasebo-kokaze-living-road-two-boys-20261209",
      "suzaka-sumizaka-knife-like-object-followed-20261208",
      "maebashi-bear-normal-commute-resumed-20261207",
      "adachi-minamihanahata-hit-on-head-20261207",
      "hiroshima-asaminami-saeki-two-voice-calls-20261208",
      "maebashi-bear-escape-emergency-shooting-20261206",
      "hiroshima-yanonishi-takasu-voice-calls-20261203",
      "tama-higashiteragata-beckoned-from-car-20261202",
      "setagaya-funabashi-school-start-time-asked-20261203",
      "kawagoe-mikubo-exposure-chased-20261201",
      "kagoshima-somuta-bicycle-stop-sign-crossing-20261201",
      "iga-uenonishi-year-end-street-guidance-20261201",
      "yamagata-nakasakurada-dangerous-driving-indictment-20261204",
      "sango-tatsunokita-get-in-the-car-voice-call-20261202",
      "suginami-wada-stomach-hit-on-way-home-20261203",
      "tokushima-kawauchi-tsurushima-voice-call-20261202",
      "maebashi-bear-sandbags-removed-bait-set-20261204",
      "shimizucho-fushimi-no-signal-crosswalk-girl-20261203",
      "arakawa-minamisenju-wrist-grabbed-voice-call-20261130",
      "maebashi-bear-trap-installed-20261203",
      "funabashi-maruyama-school-gate-crosswalk-boy-20261201",
      "taiwa-yoshioka-no-signal-crosswalk-girl-20261202",
      "musashimurayama-zanbori-follow-you-home-voice-call-20261201",
      "maebashi-bear-drain-trap-installation-20261202",
      "ina-kitsunejima-no-crosswalk-intersection-boy-20261130",
      "iwaki-komacho-crosswalk-highschool-girl-20261127",
      "setagaya-setagaya3-follow-me-voice-call-20261127",
      "ichikawamisato-bear-school-closure-escort-20261130",
      "yaizu-omamori-mimamori-service-20261117",
      "kazo-fudooka-route125-truck-left-turn-20261124",
      "suwa-nakasu-hitandrun-referral-20261124",
      "arao-friend-father-voice-call-20261124",
      "maebashi-bear-schools-reopen-20261124",
      "makurazaki-sakurayamahoncho-referral-drunk-driving-20261120",
      "maebashi-bear-holiday-weekend-judgment-20261120",
      "kawasaki-takatsu-kitamikata-stalking-20261119",
      "okayama-commute-hours-molestation-patrol-20261120",
      "takamatsu-watch-volunteer-training-20261117",
      "yamagata-nakasakurada-right-turn-drunk-driving-20261119",
      "maebashi-bear-highschool-chased-reclosure-20261120",
      "fukuoka-higashi-kashiiteriha-night-crosswalk-20261118",
      "niigata-kita-asahicho-voice-call-20261117",
      "makurazaki-sakurayamahoncho-crosswalk-drunk-driving-20261118",
      "maebashi-bear-classes-resume-20261119",
      "koshigaya-minamikoshigaya-highschool-girls-contact-20261117",
      "misato-schoolway-hitandrun-unlicensed-prison-20261112",
      "shunan-kano-bear-traces-school-closure-20261116",
      "tsu-takada-bicycle-safety-leader-20261112",
      "niigata-nishikan-yajima-car-voice-call-20261111",
      "ashikaga-yobe-voice-call-20261111",
      "ueda-suwagata-crosswalk-girl-hit-20261112",
      "fukui-city-two-voice-calls-20261110",
      "ushiku-hitachinonishi-candy-shop-lure-20261104",
      "hachinohe-asahigaoka-car-ride-lure-20261109",
      "miyakojima-dashcam-watch-agreement-20261110",
      "oita-kanonishi-left-turn-dump-student-death-20261111",
      "ogaki-all-elementary-watch-service-20261029",
      "osaka-nishinari-children-car-attack-first-trial-20261109",
      "kagoshima-shinyashiki-crosswalk-boy-hit-20261106",
      "kobe-nada-kusugaoka-hitandrun-arrest-20261105",
      "hiroshima-asakita-ochiaiminami-voice-call-20261102",
      "tokyo-nakano-mitaka-voice-calls-20261104",
      "yunomae-bicycle-car-following-20261104",
      "shiojiri-schoolway-joint-inspection-20261104",
      "national-junior-high-bicycle-accident-not-told-20261028",
      "matsumoto-arigasaki-hitandrun-referral-20261019",
      "saga-kamimine-takeo-voice-call-chase-20261022",
      "matsuyama-jobomen-crosswalk-girl-hit-20261019",
    ]))
    expect(allNewsItems.map((item) => item.slug)).toEqual(expect.arrayContaining([
      "kobe-higashinada-mikage-hitandrun-girl-20261029",
      "hamamatsu-hamana-hosoe-bicycle-truck-boy-20261027",
      "yaizu-munetaka-bicycle-hitandrun-boy-20261027",
      "ginowan-schoolway-group-commute-notice-20261023",
      "fukuroi-asaoka-left-turn-truck-girl-20261027",
      "minamialps-dodo-candy-lure-arm-grabbed-20261023",
      "shibushi-noikura-commute-moped-collision-20261026",
      "yamatokoriyama-preschool-schoolway-inspection-20261027",
      "kumamoto-kita-highschool-girls-following-20261026",
      "itoigawa-yokomachi-two-voice-calls-20261023",
      "gifu-city-watch-network-expansion-20261022",
      "matsumoto-arigasaki-hitandrun-referral-20261019",
      "saga-kamimine-takeo-voice-call-chase-20261022",
      "iwaki-jobanshimoyunagaya-crosswalk-juniorhigh-20261022",
      "kawaguchi-shibahinotsume-voice-call-20261022",
      "oita-sunset-3set-campaign-20261020",
      "shunan-ogochi-crosswalk-highschool-girl-20261021",
      "nagasaki-hoei-shindo-camera-voice-call-20261015",
      "tatebayashi-highschool-bicycle-safety-class-20261020",
      "suwa-nakasu-schoolway-hitandrun-20261015",
      "matsuyama-hatadera-following-20261017",
      "kagawa-bicycle-safety-day-20261020",
      "kumamoto-kita-two-days-stalking-20261015",
      "ofunato-masaki-bicycle-hitandrun-20261011",
      "asahikawa-higashikou-voice-call-20261008",
      "tendo-ekinishi-candy-lure-voice-call-20261002",
      "gifu-schools-intruder-drill-20261015",
      "omaezaki-sakura-schoolway-boy-hit-20261013",
      "suzuka-schoolway-crosswalk-hitandrun-arrest-20261014",
      "hiroshima-city-october-voice-calls-20261009",
      "okinoshima-schoolway-security-camera-20261001",
      "national-school-safety-volunteer-award-20261013",
      "kochi-city-schoolway-indecent-exposure-arrest-20261007",
      "sagamihara-minami-shimomizo-children-confinement-20261005",
      "matsue-higashitsuda-wrist-grabbed-20261006",
      "tsuru-schoolway-joint-inspection-20261006",
      "namerikawa-schoolway-safety-inspection-20261007",
      "isesaki-hashie-bicycle-commute-collision-20261007",
      "inzai-kikari-crosswalk-hitandrun-20261001",
      "ikoma-tawaraguchi-knife-sighting-20261002",
      "tokushima-kokufu-hiraki-voice-call-20261001",
      "kumamoto-higashi-nagamineminami-following-20261006",
    ]))
  })

  it("revalidates the catch-up articles instead of presenting old reports as current alerts", () => {
    const items = getAllNewsItems().filter((item) => item.publishedDate === "2026-12-27T13:00:00+09:00")
    expect(items).toHaveLength(15)
    for (const item of items) {
      expect(item.content).toContain("AI生成の参考イメージ")
      expect(item.content).toContain("## 情報の範囲")
      expect(item.sources.some((source) => source.startsWith("https://"))).toBe(true)
      expect(item.isBreaking).toBe(false)
    }
    expect(items.some(item => item.slug === "kumamoto-higashi-hanatate-car-voice-call-20261221")).toBe(false)
    const followup = items.find(item => item.slug === "matsumoto-satoyamabe-hitandrun-highschool-girl-20261215")!
    expect(followup.content).toContain("12月23日")
    expect(followup.content).toContain("車が特定され")
    const nagano = items.find(item => item.slug === "nagano-schoolway-safety-progress-r7-20261113")!
    expect(nagano.content).toContain("2026年11月16日")
    expect(nagano.content).toContain("134件中70件（52.2%）")
    expect(nagano.content).toContain("事故率や事故減少の実測値ではありません")
  })

  it("keeps NEWS_ITEMS within the 90-day retention window", () => {
    // 基準日を直書きすると、更新を止めた瞬間にゲートが素通りになる
    // （2026-10-02 に固定されたまま期限切れ記事が9本残っていた）。
    // 最新記事の公開日を基準にして、フィードの幅が90日を超えないことを検証する。
    const DAY_MS = 24 * 60 * 60 * 1000
    const JST_OFFSET_MS = 9 * 60 * 60 * 1000
    // 保持期間は「日」単位なので、最新記事の JST の日付の0時を基準にする
    // （時刻まで含めると、同じ日に公開された記事が数分差で落ちる）。
    const jstDayStart = (ms: number) => Math.floor((ms + JST_OFFSET_MS) / DAY_MS) * DAY_MS - JST_OFFSET_MS
    const newest = Math.max(...NEWS_ITEMS.map((item) => new Date(item.publishedDate).getTime()))
    const cutoff = jstDayStart(newest) - 90 * DAY_MS
    for (const item of NEWS_ITEMS) {
      expect(new Date(item.publishedDate).getTime(), `${item.slug} is older than the 90-day retention window`)
        .toBeGreaterThanOrEqual(cutoff)
    }
  })

  it("does not pin a linux-only rollup binary as a direct application dependency", () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"))

    expect(packageJson.packageManager).toMatch(/^pnpm@/)
    expect(packageJson.dependencies?.["@rollup/rollup-linux-x64-gnu"]).toBeUndefined()
  })

  it("keeps pnpm lockfile aligned with direct school-route-news markdown dependencies", () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"))
    const pnpmLock = fs.readFileSync(path.join(ROOT, "pnpm-lock.yaml"), "utf8")

    expect(packageJson.dependencies?.["remark-gfm"]).toBe("^4.0.1")
    expect(pnpmLock).toContain("remark-gfm")
  })
})

describe("daily habit v3 data quality gates", () => {
  it("normalizes location.prefecture to formal prefecture names or 全国", () => {
    const validRegions = new Set<string>([NATIONWIDE, ...ALL_PREFECTURES])
    for (const item of NEWS_ITEMS) {
      expect(validRegions.has(item.location.prefecture), `${item.slug}: ${item.location.prefecture}`).toBe(true)
    }
  })

  it("keeps ids and slugs unique across the feed", () => {
    const ids = NEWS_ITEMS.map((item) => item.id)
    const slugs = NEWS_ITEMS.map((item) => item.slug)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(slugs).size).toBe(slugs.length)
  })

  it("attaches そなえの一言 (actionAdvice) to every accident/suspicious item", () => {
    const riskItems = NEWS_ITEMS.filter(
      (item) => item.category === "accident" || item.category === "suspicious"
    )
    expect(riskItems.length).toBeGreaterThan(0)
    for (const item of riskItems) {
      expect(item.actionAdvice, `${item.slug} is missing actionAdvice`).toBeTruthy()
      expect(item.actionAdvice!.length, `${item.slug}: actionAdvice too long`).toBeLessThanOrEqual(60)
      expect(item.actionAdvice, `${item.slug}: actionAdvice must be a concrete action`).not.toContain(
        "気をつけましょう"
      )
    }
  })

  it("references only existing thumbnail files", () => {
    for (const item of NEWS_ITEMS) {
      if (!item.thumbnailUrl) continue
      const filePath = path.join(ROOT, "public", item.thumbnailUrl)
      expect(fs.existsSync(filePath), `${item.slug}: missing ${item.thumbnailUrl}`).toBe(true)
    }
  })

  it("derives the landing preview from NEWS_ITEMS (no manual array drift)", () => {
    const preview = getLandingNewsPreview(5)
    const top5 = getAllNewsItems().slice(0, 5)

    expect(preview.map((p) => p.slug)).toEqual(top5.map((i) => i.slug))
    expect(preview.map((p) => p.thumbnailUrl)).toEqual(top5.map((i) => i.thumbnailUrl))
    expect(preview.map((p) => p.title)).toEqual(top5.map((i) => i.title))
  })
})

describe("thumbnail coverage", () => {
  it("gives every news item a thumbnailUrl whose file exists", () => {
    for (const item of NEWS_ITEMS) {
      expect(item.thumbnailUrl, `${item.slug}: thumbnailUrl is missing`).toBeTruthy()
      const file = path.join(ROOT, "public", item.thumbnailUrl as string)
      expect(fs.existsSync(file), `${item.slug}: ${item.thumbnailUrl} does not exist`).toBe(true)
    }
  })

  it("keeps every contentImages entry pointing at an existing file", () => {
    for (const item of NEWS_ITEMS) {
      for (const image of item.contentImages ?? []) {
        expect(image.description.length, `${item.slug}/${image.id}: description is empty`).toBeGreaterThan(0)
        expect(fs.existsSync(path.join(ROOT, "public", image.url)), `${item.slug}/${image.id}: ${image.url} does not exist`).toBe(true)
      }
    }
  })

  // 存在チェックだけでは ImageMagick の暫定画像（数十KBの図形）がすり抜ける。
  // 実画像（Gemini 生成）は 500KB 以上になるため、小さすぎる・JPEG でない・同一内容の画像を弾く。
  // 失敗したら: 該当ファイルを削除して `npx tsx scripts/generate-missing-images.ts news` で本生成する。
  // 冷えた環境では 171 ファイルの読み込みと md5 計算が既定 5 秒を超えるため、タイムアウトを広げる
  // （アサーション自体は変更していない）。
  it("uses generated artwork, not placeholder images, for every referenced image", { timeout: 30000 }, () => {
    const MIN_GENERATED_BYTES = 100_000
    const seen = new Map<string, string>()
    for (const item of NEWS_ITEMS) {
      const urls = [item.thumbnailUrl, ...(item.contentImages ?? []).map((image) => image.url)].filter((url): url is string => Boolean(url))
      for (const url of urls) {
        const bytes = fs.readFileSync(path.join(ROOT, "public", url))
        const label = `${item.slug}: ${url}`
        expect(bytes.length, `${label} is ${bytes.length} bytes (placeholder?)`).toBeGreaterThanOrEqual(MIN_GENERATED_BYTES)
        expect(bytes[0] === 0xff && bytes[1] === 0xd8, `${label} is not a JPEG`).toBe(true)
        expect(url, `${label} must use a .jpg extension`).toMatch(/\.jpe?g$/)
        const digest = createHash("md5").update(bytes).digest("hex")
        expect(seen.get(digest), `${label} duplicates ${seen.get(digest)}`).toBeUndefined()
        seen.set(digest, label)
      }
    }
  })
})
