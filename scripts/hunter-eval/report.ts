// =============================================
// きけんハンター 正確さの計測: 結果を写真に重ねて目で見る HTML (純粋ロジック)
//  青 = 表示枠 / 緑 = 当たり枠 / 赤 = 見るべき 1 点 / 黄の点線 = 人が付けた正解(必ず見つけたい危険)
// label を 2 つ以上渡すと、同じ写真の結果を横に並べる(直す前と後を見比べる)。
// =============================================

import type { HunterAnalyzeResult, HunterHazard, HunterRegion } from "@/lib/hunter/types"

import type { HazardVerdict, PhotoScore, PhotoTruth, TruthArea } from "./score"

export interface ReportCell {
  readonly result: HunterAnalyzeResult
  readonly score: PhotoScore
}

export interface ReportRow {
  readonly photo: string
  readonly imageUrl: string
  readonly truth: PhotoTruth
  /** 計測の名前(label)ごとの結果。同じ写真を何度も測ったときは最初の 1 回。 */
  readonly cells: Readonly<Record<string, ReportCell | undefined>>
}

const VERDICT_MARK: Record<HazardVerdict["verdict"], string> = { hit: "○", "wrong-kind": "△", "off-target": "×" }

/** AI が書いた文をそのまま HTML にしない。 */
function esc(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string)
}

const pct = (v: number) => (v * 100).toFixed(2)

function box(r: HunterRegion, style: string): string {
  return `<rect x="${pct(r.x)}" y="${pct(r.y)}" width="${pct(r.w)}" height="${pct(r.h)}" ${style} vector-effect="non-scaling-stroke"/>`
}

function truthBox([x0, y0, x1, y1]: TruthArea): string {
  return box({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, `fill="none" stroke="#ffd400" stroke-width="2" stroke-dasharray="6 4"`)
}

function overlay(truth: PhotoTruth, hazards: readonly HunterHazard[]): string {
  const answers = (truth.must ?? []).flatMap((item) => item.areas.map(truthBox))
  const found = hazards.flatMap((h) => [
    box(h.region, `fill="none" stroke="#2f6fdf" stroke-width="2"`),
    box(h.hitRegion ?? h.region, `fill="rgba(21,158,114,.3)" stroke="#159E72" stroke-width="2"`),
  ])
  return [...answers, ...found].join("")
}

/** 番号と赤い点。写真の縦横比でゆがまないように、SVG ではなく要素で置く。 */
function pins(hazards: readonly HunterHazard[]): string {
  return hazards
    .map((h, i) => {
      const p = h.focusPoint ?? { x: h.region.x + h.region.w / 2, y: h.region.y + h.region.h / 2 }
      return `<b class="pin" style="left:${pct(p.x)}%;top:${pct(p.y)}%">${i + 1}</b>`
    })
    .join("")
}

function describe(cell: ReportCell): string {
  const notes = new Map((cell.result.parentNotes ?? []).map((n) => [n.hazardId, n]))
  const items = cell.result.hazards.map((h, i) => {
    const verdict = cell.score.verdicts[i]
    const note = notes.get(h.id)
    return (
      `<li>${verdict ? VERDICT_MARK[verdict.verdict] : ""} <b>${esc(h.type)}</b> <small>${esc(h.kind ?? "")}</small><br/>` +
      `${esc(h.kidExplanation)} / ${esc(h.safeAction)}` +
      `${note?.evidence ? `<br/><small>おうちの人: ${esc(note.evidence)}${note.onSite ? ` / 現地: ${esc(note.onSite)}` : ""}</small>` : ""}</li>`
    )
  })
  const missed = cell.score.mustMissed.length > 0 ? `<p class="miss">見のがし: ${esc(cell.score.mustMissed.join(", "))}</p>` : ""
  const guide = cell.result.mode === "guide" ? `<p>ガイド表示(${esc(cell.result.fallbackReason ?? "")})</p>` : ""
  return `${guide}<ol>${items.join("")}</ol>${missed}`
}

function renderCell(row: ReportRow, label: string): string {
  const cell = row.cells[label]
  if (!cell) return `<td>未実行</td>`
  return (
    `<td><div class="ph"><img src="${esc(row.imageUrl)}" alt=""/>` +
    `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${overlay(row.truth, cell.result.hazards)}</svg>` +
    `${pins(cell.result.hazards)}</div>${describe(cell)}</td>`
  )
}

export function renderReport(rows: readonly ReportRow[], labels: readonly string[]): string {
  const head = labels.map((l) => `<th>${esc(l)}</th>`).join("")
  const body = rows
    .map((row) => `<tr><th>${esc(row.photo)}</th>${labels.map((l) => renderCell(row, l)).join("")}</tr>`)
    .join("\n")
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><title>きけんハンター 計測結果</title>
<style>body{font-family:system-ui,sans-serif;margin:16px;line-height:1.5}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:8px;vertical-align:top;text-align:left}
td{width:440px}.ph{position:relative;width:420px}.ph img{width:100%;display:block}.ph svg{position:absolute;inset:0;width:100%;height:100%}
.pin{position:absolute;transform:translate(-50%,-50%);width:20px;height:20px;border-radius:50%;background:#e0342f;color:#fff;font-size:12px;line-height:20px;text-align:center}
.miss{color:#b3261e;font-weight:700}small{color:#555}</style>
<h1>きけんハンター 計測結果</h1>
<p>青 = 表示枠 / 緑 = 当たり枠 / 赤 = 見るべき 1 点 / 黄の点線 = 必ず見つけたい危険。○ 的中 △ 種類ちがい × 的外れ</p>
<table><tr><th>写真</th>${head}</tr>
${body}</table></html>`
}
