// =============================================
// きけんハンター 正確さの計測: 正解つきの写真を、アプリと同じ入口(analyzeHunterImage)で解析して採点する
//
// 使い方(写真 1 枚につき AI を 3 回呼ぶ。鍵や環境変数の値は出力しない):
//   公開画像 16 枚で測る:
//     npx tsx --env-file=.env.local scripts/hunter-eval/bench.ts --label after
//   手元の写真で測る(正解の書き方は truth.public.json と同じ。file を書かなければ --photos から同じ名前を探す):
//     npx tsx --env-file=.env.local scripts/hunter-eval/bench.ts --photos <写真のフォルダ> --truth <正解.json> --label after
//   保存済みの結果を採点し直すだけ(API 代 0): --offline を付ける
//   前の計測と並べて見る: --compare before(report.html に 2 つ並ぶ)
// どの AI で測るか: アプリと同じ順(ANTHROPIC_API_KEY があれば Claude → だめなら Gemini)。片方だけを測るときは、もう片方の鍵を空にして実行する。
// 主なオプション: --only P1,S(名前の先頭一致) / --concurrency 4 / --repeat 2(同じ写真の揺れを見る) / --no-crop(切り出しなし)
// 同時に多く送ると、回線の上りが詰まって時間切れが増える。まず 4〜6 で測る。
// 出力: .tmp/hunter-bench/<label>/<写真>.<回>.json(結果と、AI の生の応答・時間・トークン数)と report.html(写真に重ねた一覧)
// 写真は、顔やナンバーが写っていないもの(アプリと同じく、ぼかし済み)を使うこと。
// =============================================

import { createRequire } from "module"
import fs from "fs"
import path from "path"
import { pathToFileURL } from "url"

import { calculateCost } from "@/lib/api-cost-calculator"
import { extractHunterJson } from "@/lib/hunter/ai-json"
import { validateHunterResponse } from "@/lib/hunter/ai-schema"
import { analyzeHunterImage, type HunterAiUsage } from "@/lib/hunter/hunter-ai"
import { CROP_MAX_EDGE, cropArea, cropRectFor, type PhotoCropper } from "@/lib/hunter/photo-crop"
import { selectCandidates } from "@/lib/hunter/sanitize"
import { MAX_SURVEY_POINTS } from "@/lib/hunter/survey-prompt"
import type { HunterAccidentSummary, HunterAnalyzeResult, HunterHazard } from "@/lib/hunter/types"

import { renderReport, type ReportRow } from "./report"
import { scorePhoto, summarizeScores, withHitZones, type PhotoScore, type PhotoTruth } from "./score"

type TruthTable = Readonly<Record<string, PhotoTruth>>

const NO_ACCIDENT: HunterAccidentSummary = {
  hasData: false, riskScore: 0, riskLevel: "safe", riskLabel: "", riskEmoji: "", totalAccidents: 0,
  childInvolved: 0, topAccidentType: null, peakTimeSlot: null, kidMessage: "",
}
const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" }

interface RecordedCall { readonly ms: number; readonly status: number; readonly body: unknown }
interface BenchRecord {
  readonly photo: string
  readonly run: number
  readonly ms: number
  readonly result: HunterAnalyzeResult
  readonly usage: readonly HunterAiUsage[]
  readonly calls: readonly RecordedCall[]
}

function arg(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : null
}
const flag = (name: string) => process.argv.includes(`--${name}`)

const FLAGS = ["--offline", "--no-crop"]
const VALUE_OPTIONS = ["--photos", "--truth", "--label", "--compare", "--only", "--repeat", "--concurrency", "--thinking", "--review-thinking"]
/** 打ちまちがい(-offline など)や help で、お金のかかる計測を始めない。 */
function rejectUnknownOptions(): void {
  const args = process.argv.slice(2)
  const unknown = args.filter((a, i) => !FLAGS.includes(a) && !VALUE_OPTIONS.includes(a) && !VALUE_OPTIONS.includes(args[i - 1]))
  if (unknown.length > 0) throw new Error(`知らない引数です: ${unknown.join(" ")}(使えるもの: ${[...VALUE_OPTIONS, ...FLAGS].join(" ")})`)
}

/** 写真の場所。正解に file があればそれ、無ければ --photos のフォルダの同じ名前。見つからなければ null。 */
function photoFile(name: string, truth: PhotoTruth, dir: string | null): string | null {
  if (truth.file) return path.resolve(truth.file)
  if (!dir || !fs.existsSync(dir)) return null
  const found = fs.readdirSync(dir).find((f) => path.parse(f).name === name && MIME[path.extname(f).toLowerCase()])
  return found ? path.resolve(dir, found) : null
}

/** 本番の Cloudflare Images の代わりに、sharp(next が使っているもの)で同じ範囲を切り出す。 */
function sharpCropper(): PhotoCropper {
  const load = createRequire(createRequire(path.resolve("package.json")).resolve("next/package.json"))
  const sharp = load("sharp") as (input: Buffer) => any
  return async (image, regions) => {
    const input = Buffer.from(image.slice(image.indexOf(",") + 1), "base64")
    const { width, height } = await sharp(input).metadata()
    return Promise.all(
      regions.map(async (region) => {
        const rect = cropRectFor(region, { width, height })
        const { data, info } = await sharp(input)
          .extract(rect)
          .resize({ width: CROP_MAX_EDGE, height: CROP_MAX_EDGE, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer({ resolveWithObject: true })
        return {
          dataUrl: `data:image/webp;base64,${data.toString("base64")}`,
          area: cropArea(rect, { width, height }),
          size: { width: info.width, height: info.height },
        }
      }),
    )
  }
}

/** 控えた生の応答から、1 回目(さがす)で挙がった候補を採点できる形にする。1 回目が無ければ null。 */
function surveyHazards(record: BenchRecord): HunterHazard[] | null {
  const found = record.calls.flatMap((call) => {
    const parts = (call.body as any)?.candidates?.[0]?.content?.parts
    const text = Array.isArray(parts) ? parts.map((p: any) => p.text ?? "").join("") : ""
    const json = extractHunterJson(text)
    return json.ok && (json.value as any)?.dangerPoints ? [validateHunterResponse(json.value).dangerPoints] : []
  })
  if (found.length === 0) return null
  return withHitZones(selectCandidates(found.flat(), MAX_SURVEY_POINTS).map((p, i) => ({
    id: String(i), type: "", kind: p.kind, region: p.region, focusPoint: p.focus, severity: p.severity ?? "medium",
    confidence: p.confidence ?? 0, kidExplanation: "", safeAction: "",
  })))
}

/**
 * 計測用: --thinking(さがす)/ --review-thinking(見直す)で、考える深さを変えて比べる(Claude は effort、Gemini は thinkingLevel)。
 * 指定しない段階は、アプリの設定のまま。
 */
function withThinking(init: RequestInit | undefined): RequestInit | undefined {
  if (typeof init?.body !== "string") return init
  const body = JSON.parse(init.body)
  const isClaude = Array.isArray(body.messages)
  const isReview = isClaude ? init.body.includes("別の点検員が、1枚目の写真から") : Boolean(body.generationConfig?.responseSchema?.properties?.points)
  const level = arg(isReview ? "review-thinking" : "thinking")
  if (!level) return init
  const changed = isClaude
    ? { ...body, output_config: { ...body.output_config, effort: level } }
    : { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: { thinkingLevel: level.toUpperCase() } } }
  const next = JSON.stringify(changed)
  // Claude の SDK は本文の長さを見出しに書く。直さないと、途中で切れた本文として 400 になる
  const headers = new Headers(init.headers)
  if (headers.has("content-length")) headers.set("content-length", String(Buffer.byteLength(next)))
  return { ...init, headers, body: next }
}

/** AI への通信の応答だけを控える(送った画像・見出し・鍵は控えない)。 */
function recordResponses(sink: () => RecordedCall[] | undefined): void {
  const original = globalThis.fetch
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const target = sink()
    const startedAt = Date.now()
    const response = await original(input, withThinking(init))
    if (target) {
      const text = await response.clone().text()
      let body: unknown = text.slice(0, 2000)
      try {
        body = JSON.parse(text)
      } catch {
        // 読めない応答は先頭だけ残す
      }
      target.push({ ms: Date.now() - startedAt, status: response.status, body })
    }
    return response
  }) as typeof fetch
}

async function mapLimit<T>(items: readonly T[], limit: number, run: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await run(items[next++])
    }),
  )
}

async function measure(photos: readonly { name: string; file: string }[], outDir: string): Promise<void> {
  const { AsyncLocalStorage } = await import("async_hooks")
  const store = new AsyncLocalStorage<RecordedCall[]>()
  recordResponses(() => store.getStore())
  const repeat = Math.max(1, Number(arg("repeat") ?? "1"))
  // --no-crop: 切り出しができなかったとき(本番の枠切れ・失敗)と同じ条件で測る
  const cropper: PhotoCropper = flag("no-crop") ? async (_image, regions) => regions.map(() => null) : sharpCropper()
  const jobs = photos.flatMap((photo) => Array.from({ length: repeat }, (_, run) => ({ ...photo, run })))
  await mapLimit(jobs, Number(arg("concurrency") ?? "4"), async ({ name, file, run }) => {
    const dataUrl = `data:${MIME[path.extname(file).toLowerCase()]};base64,${fs.readFileSync(file).toString("base64")}`
    const calls: RecordedCall[] = []
    const usage: HunterAiUsage[] = []
    const startedAt = Date.now()
    const result = await store.run(calls, () =>
      analyzeHunterImage(dataUrl, {
        sessionId: `${name}-${run}`,
        accidentSummary: NO_ACCIDENT,
        onUsage: (u) => usage.push(u),
        cropper,
      }),
    )
    const record: BenchRecord = { photo: name, run, ms: Date.now() - startedAt, result, usage, calls }
    fs.writeFileSync(path.join(outDir, `${name}.${run}.json`), JSON.stringify(record, null, 1))
  })
}

const pct = (v: number | null) => (v === null ? "  -" : `${Math.round(v * 100)}%`.padStart(4))

function readRecords(outDir: string, truth: TruthTable, only: (name: string) => boolean): BenchRecord[] {
  if (!fs.existsSync(outDir)) return []
  return fs
    .readdirSync(outDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(outDir, f), "utf8")) as BenchRecord)
    .filter((r) => truth[r.photo] && only(r.photo))
    .sort((a, b) => a.photo.localeCompare(b.photo) || a.run - b.run)
}

/** 写真に重ねた一覧(report.html)。labels を 2 つ渡すと横に並べる。 */
function writeHtml(benchDir: string, labels: readonly string[], truth: TruthTable, only: (name: string) => boolean): void {
  const byLabel = labels.map((label) => ({ label, records: readRecords(path.join(benchDir, label), truth, only) }))
  const names = [...new Set(byLabel.flatMap(({ records }) => records.map((r) => r.photo)))].sort()
  const rows: ReportRow[] = names.flatMap((name) => {
    const file = photoFile(name, truth[name], arg("photos"))
    if (!file) return []
    const cells = Object.fromEntries(
      byLabel.map(({ label, records }) => {
        const first = records.find((r) => r.photo === name)
        return [label, first && { result: first.result, score: scorePhoto(truth[name], first.result.hazards) }]
      }),
    )
    return [{ photo: name, imageUrl: pathToFileURL(file).href, truth: truth[name], cells }]
  })
  if (rows.length === 0) return
  const out = path.join(benchDir, labels[labels.length - 1], "report.html")
  fs.writeFileSync(out, renderReport(rows, labels))
  process.stdout.write(`写真に重ねた一覧: ${out}\n`)
}

function report(outDir: string, truth: TruthTable, only: (name: string) => boolean): void {
  const records = readRecords(outDir, truth, only)
  if (records.length === 0) throw new Error("採点する結果がありません")
  const scored = records.map((r) => ({ record: r, score: scorePhoto(truth[r.photo], r.result.hazards) }))
  for (const { record, score } of scored) {
    const marks = score.verdicts.map((v) => `${v.verdict === "hit" ? (v.tapHits === false ? "◇" : "○") : v.verdict === "wrong-kind" ? "△" : "×"}${v.kind}${v.truthId ? `→${v.truthId}` : ""}`)
    const mode = record.result.mode === "guide" ? `[${record.result.fallbackReason}] ` : ""
    process.stdout.write(
      `${record.photo.padEnd(16)} ${String(Math.round(record.ms / 100) / 10).padStart(5)}s ${mode}${marks.join(" ")}` +
        `${score.mustMissed.length > 0 ? `  見のがし: ${score.mustMissed.join(",")}` : ""}\n`,
    )
  }
  const groups: [string, (name: string) => boolean][] = [
    ["実写", (n) => n.startsWith("R")],
    ["写実画像", (n) => n.startsWith("P")],
    ["3D場面", (n) => n.startsWith("S")],
    ["全部", () => true],
  ]
  const line = (label: string, scores: readonly PhotoScore[]) => {
    const s = summarizeScores(scores)
    process.stdout.write(
      `== ${label}: 写真${s.photos} 危険${s.hazards} 的中${pct(s.precision)} (○${s.hit} △${s.wrongKind} ×${s.offTarget}) ` +
        `見つけた割合${pct(s.recall)} 押して当たる${pct(s.tapRate)} 危険なし写真での誤報${s.negativeFalseAlarms}/${s.negatives}\n`,
    )
  }
  for (const [label, match] of groups) {
    const rows = scored.filter(({ record }) => match(record.photo))
    if (rows.length === 0) continue
    line(label, rows.map((r) => r.score))
    const survey = rows.flatMap(({ record }) => {
      const hazards = surveyHazards(record)
      return hazards ? [scorePhoto(truth[record.photo], hazards)] : []
    })
    if (survey.length === rows.length) line(`  (1回目だけなら)`, survey)
  }
  const usage = records.flatMap((r) => r.usage)
  const tokens = (key: "inputTokens" | "outputTokens") => usage.reduce((n, u) => n + u[key], 0)
  const cost = usage.reduce(
    (n, u) => n + calculateCost({ provider: u.provider, model: u.model ?? process.env.GEMINI_VISION_MODEL ?? "gemini-3.5-flash", inputTokens: u.inputTokens, outputTokens: u.outputTokens }),
    0,
  )
  const times = records.map((r) => r.ms).sort((a, b) => a - b)
  const byProvider = (provider: HunterAiUsage["provider"]) => usage.filter((u) => u.provider === provider).length
  process.stdout.write(
    `時間: まんなか ${(times[Math.floor(times.length / 2)] / 1000).toFixed(1)}s 最長 ${(times[times.length - 1] / 1000).toFixed(1)}s / ` +
      `AI の呼び出し ${usage.length}回(Claude ${byProvider("anthropic")} / Gemini ${byProvider("gemini")}) 入力 ${tokens("inputTokens")} 出力 ${tokens("outputTokens")} トークン 約 $${cost.toFixed(3)}(1枚 $${(cost / records.length).toFixed(4)})\n`,
  )
}

async function main(): Promise<void> {
  rejectUnknownOptions()
  const label = arg("label") ?? "run"
  const compare = arg("compare")
  const truth = JSON.parse(fs.readFileSync(arg("truth") ?? "scripts/hunter-eval/truth.public.json", "utf8")) as TruthTable
  const prefixes = arg("only")?.split(",") ?? null
  const only = (name: string) => !prefixes || prefixes.some((p) => name.startsWith(p))
  const benchDir = path.resolve(".tmp", "hunter-bench")
  const outDir = path.join(benchDir, label)
  if (!flag("offline")) {
    const photos = Object.keys(truth).filter(only).flatMap((name) => {
      const file = photoFile(name, truth[name], arg("photos"))
      return file ? [{ name, file }] : []
    })
    if (photos.length === 0) throw new Error("写真が見つかりません(--photos に写真のフォルダを指定してください)")
    fs.mkdirSync(outDir, { recursive: true })
    await measure(photos, outDir)
  }
  report(outDir, truth, only)
  writeHtml(benchDir, compare ? [compare, label] : [label], truth, only)
}

main().catch((err) => {
  process.stderr.write(`計測を中断しました: ${err instanceof Error ? err.message : "error"}\n`)
  process.exit(1)
})
