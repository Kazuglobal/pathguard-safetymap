"use client"

import { useState, useSyncExternalStore } from "react"
import { SchoolTimeLinks } from "@/components/accidents/school-time-links"
import { isWholeCity, loadAreaIndex, type AreaIndex } from "@/lib/accidents/areas"
import { ACCIDENT_PREFECTURES } from "@/lib/accidents/prefectures"
import { sourceForArea } from "@/lib/accidents/school-route-sources"
import type { Participant } from "@/lib/accidents/places"
import { weekdayAreaCode, weekdayAreaId } from "@/lib/accidents/weekday-area"
import { TOWN_YEARS, countText } from "@/lib/lp-town"

const field = "block min-h-12 w-full min-w-0 rounded-xl border border-forest/30 bg-white px-3 py-2 text-base text-ink"
const labels = { all: "人身事故", pedestrian: "歩行者が関わった人身事故", bicycle: "自転車が関わった人身事故" }
const subscribe = () => () => {}

export function AreaPicker() {
  // 操作を受け付ける前に選択されると、表示だけが変わり市区町村が読み込まれない。
  const ready = useSyncExternalStore(subscribe, () => true, () => false)
  const [prefecture, setPrefecture] = useState("")
  const [municipality, setMunicipality] = useState("")
  const [participant, setParticipant] = useState<Participant>("pedestrian")
  const [index, setIndex] = useState<AreaIndex | null>(null)
  const [failed, setFailed] = useState(false)
  const [report, setReport] = useState<typeof import("@/lib/accidents/weekday-towns") | null>(null)
  const [reportFailed, setReportFailed] = useState(false)

  async function loadTowns() {
    setFailed(false)
    try {
      setIndex(await loadAreaIndex())
    } catch {
      setFailed(true)
    }
  }

  function loadReport() {
    // 初期表示では全国分の市区町村集計を読み込まない。選択した地域は送信しない。
    setReportFailed(false)
    void import("@/lib/accidents/weekday-towns").then(setReport, () => setReportFailed(true))
  }

  function selectRegion(code: string) {
    setPrefecture(code)
    setMunicipality("")
    if (code && !index) void loadTowns()
    if (code && !report) loadReport()
  }

  const region = ACCIDENT_PREFECTURES.find(item => item.code === prefecture)
  const towns = index && region
    ? [...index.cities, ...index.towns].filter(item => item.code.startsWith(prefecture)).sort((a, b) => a.code.localeCompare(b.code))
    : []
  const town = towns.find(item => item.code === municipality)
  const wholeHamamatsu = weekdayAreaCode(municipality) === "22130"
  const reportLabel = !town ? null
    : wholeHamamatsu ? "浜松市全体の件数とCSV"
    : isWholeCity(municipality) ? town.name + "全体の件数と区別の表・CSV"
    : town.name + "の件数とCSV"
  const counts = report && region && report.hasWeekdayCounts(municipality || prefecture)
    ? report.weekdayCounts(municipality || prefecture)[participant] : null
  const source = region && sourceForArea(region.code, town)

  return (
    <div className="mt-4 rounded-2xl border border-forest/20 bg-white p-4 leading-6 sm:p-6 [@media(scripting:none)]:hidden">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0 space-y-1">
          <span className="text-sm font-bold">都道府県</span>
          <select className={field} disabled={!ready} value={prefecture} onChange={event => selectRegion(event.target.value)}>
            <option value="">{ready ? "選んでください" : "準備中…"}</option>
            {ACCIDENT_PREFECTURES.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <label className="min-w-0 space-y-1">
          <span className="text-sm font-bold">市区町村</span>
          <select className={field} value={municipality} disabled={!region || !index} onChange={event => setMunicipality(event.target.value)}>
            <option value="">{!region ? "都道府県を選んでください" : index ? region.name + "全体" : failed ? "読み込み失敗" : "読み込み中…"}</option>
            {towns.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
      </div>
      {region && failed && (
        <p role="alert" className="mt-2 text-sm">市区町村の一覧を取得できませんでした。<button type="button" className="min-h-11 font-bold underline" onClick={loadTowns}>再読み込み</button></p>
      )}
      {region && (
        <div className="mt-5 border-t border-ink/10 pt-4">
          <div role="status" className="text-sm">
            <h3 className="text-lg font-bold">{town?.name ?? region.name}の通学路</h3>
            {source ? (
              <p className="mt-2">
                {town ? "地域の公開資料" : `${region.name}の公開例`}　<a href={source.url}>{source.name}の{source.label}</a>
              </p>
            ) : town && (
              <p className="mt-2">
                この地域の点検資料は未掲載です。自治体のサイトで「<strong>{region.name} {town.name} 通学路 合同点検 対策箇所図</strong>」と検索し、学校名と年度を確かめてください。
              </p>
            )}
          </div>
          <label className="mt-4 block space-y-1">
            <span className="text-sm font-bold">事故マップに表示する対象</span>
            <select className={field} value={participant} onChange={event => setParticipant(event.target.value as Participant)}>
              <option value="pedestrian">歩行者が関わった事故</option>
              <option value="bicycle">自転車が関わった事故</option>
              <option value="all">移動手段を問わない</option>
            </select>
          </label>
          <div aria-live="polite" aria-atomic="true" className="mt-4 text-sm">
            {counts ? (
              <>
                <p className="font-bold">
                  {wholeHamamatsu ? "浜松市全体" : town?.name ?? region.name}で平日に起きた{labels[participant]}（{TOWN_YEARS.first}〜{TOWN_YEARS.last}年）
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-center font-bold tabular-nums">
                  <p className="rounded-lg bg-paper py-2">朝<strong className="ml-1 text-lg">{countText(counts.morning)}</strong><span className="block text-xs">7〜8時台の2時間</span></p>
                  <p className="rounded-lg bg-paper py-2">午後<strong className="ml-1 text-lg">{countText(counts.afternoon)}</strong><span className="block text-xs">14〜16時台の3時間</span></p>
                </div>
                {wholeHamamatsu && <p className="mt-2">区の再編があったため、件数は浜松市全体です。地図では選択した地域を表示します。</p>}
                <p className="mt-2 text-ink-soft">全年齢が対象です。地図の一覧に出ない1件だけの場所も含みます。時間の長さや交通量が異なるため、件数だけで危険度は比べられません。</p>
              </>
            ) : reportFailed ? (
              <p>事故件数を取得できませんでした。<button type="button" className="min-h-11 font-bold underline" onClick={loadReport}>件数を再読み込み</button></p>
            ) : report ? "選択した地域の集計はありません。" : "事故件数を読み込み中…"}
          </div>
          <SchoolTimeLinks prefecture={prefecture} municipality={municipality} participant={participant} />
          <a href={region.path + "#" + weekdayAreaId(municipality)} className="mt-2 inline-flex min-h-11 items-center text-sm">
            {reportLabel ?? region.name + "の時間帯別の表とCSV"}
          </a>
        </div>
      )}
    </div>
  )
}
