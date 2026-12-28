"use client"

import Link from "next/link"
import { useState } from "react"
import { SchoolTimeLinks } from "@/components/accidents/school-time-links"
import { isWholeCity, loadAreaIndex, type AreaIndex } from "@/lib/accidents/areas"
import { ACCIDENT_PREFECTURES } from "@/lib/accidents/prefectures"
import { schoolRouteSource } from "@/lib/accidents/school-route-sources"
import type { Participant } from "@/lib/accidents/places"

const field = "block min-h-12 w-full min-w-0 rounded-xl border border-forest/30 bg-white px-3 py-2 text-base text-ink"

export function AreaPicker() {
  const [prefecture, setPrefecture] = useState("")
  const [municipality, setMunicipality] = useState("")
  const [participant, setParticipant] = useState<Participant>("pedestrian")
  const [index, setIndex] = useState<AreaIndex | null>(null)
  const [failed, setFailed] = useState(false)

  async function loadTowns() {
    setFailed(false)
    try {
      setIndex(await loadAreaIndex())
    } catch {
      setFailed(true)
    }
  }

  function selectRegion(code: string) {
    setPrefecture(code)
    setMunicipality("")
    if (code && !index) void loadTowns()
  }

  const region = ACCIDENT_PREFECTURES.find(item => item.code === prefecture)
  const towns = index && region
    ? [...index.cities, ...index.towns].filter(item => item.code.startsWith(prefecture)).sort((a, b) => a.code.localeCompare(b.code))
    : []
  const town = towns.find(item => item.code === municipality)
  const example = region && schoolRouteSource(region.code)
  const matches = example && (town?.code === example.code ||
    (isWholeCity(example.code) && town?.name.startsWith(example.name) && town.name.endsWith("区")))

  return (
    <div className="mt-4 rounded-2xl border border-forest/20 bg-white p-4 leading-6 sm:p-6 [@media(scripting:none)]:hidden">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0 space-y-1">
          <span className="text-sm font-bold">都道府県</span>
          <select className={field} value={prefecture} onChange={event => selectRegion(event.target.value)}>
            <option value="">選んでください</option>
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
      {region && example && (
        <div className="mt-5 border-t border-ink/10 pt-4">
          <div role="status" className="text-sm">
            <h3 className="text-lg font-bold">{town?.name ?? region.name}の通学路</h3>
            {!town || matches ? (
              <p className="mt-2">
                {town ? "地域の公開資料" : `${region.name}の公開例`}　<a href={example.url}>{example.name}の{example.label}</a>
              </p>
            ) : (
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
          <SchoolTimeLinks prefecture={prefecture} municipality={municipality} participant={participant} />
          <Link href={region.path + "#weekday"} className="mt-2 inline-flex min-h-11 items-center text-sm">{region.name}の平日の時間別件数とCSV</Link>
        </div>
      )}
    </div>
  )
}
