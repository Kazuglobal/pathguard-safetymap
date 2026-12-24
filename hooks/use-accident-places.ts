'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

import { loadAreaIndex, loadPlaceFile, placeFilePath, townsAround, type AreaIndex, type AreaSelection, type Point } from '@/lib/accidents/areas'
import { metersBetween, type AccidentPlace, type PlaceFile } from '@/lib/accidents/places'

/** 現在地や学校のまわりを見るときの、中心と半径 */
export interface Around extends Point {
  meters: number
}

interface Loaded {
  key: string
  /** 市区町村・都道府県・全国のファイル。「まわり」を見ているときは null */
  file: PlaceFile | null
  places: readonly AccidentPlace[]
}

export type AccidentPlacesState = { status: 'loading' } | { status: 'error' } | ({ status: 'ready' } & Omit<Loaded, 'key'>)

/** 市区町村の一覧。読めないときは null のままにして、町の画面は使えるようにする */
export function useAreaIndex(attempt = 0): { index: AreaIndex | null; failed: boolean } {
  const [index, setIndex] = useState<AreaIndex | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    setFailed(false)
    loadAreaIndex().then((loaded) => { if (current) setIndex(loaded) }, () => { if (current) setFailed(true) })
    return () => { current = false }
  }, [attempt])
  return { index, failed }
}

/** となりの町と重なる場所は、どちらのファイルにも入っているので1つにする */
async function loadAround(index: AreaIndex, around: Around): Promise<AccidentPlace[]> {
  const files = await Promise.all(townsAround(index, around, around.meters).map((code) => loadPlaceFile({ prefecture: code.slice(0, 2), municipality: code })))
  // 同じ場所なら、いつも出す方(事故が少ない町のファイル)を残す
  const places = new Map<string, AccidentPlace>()
  for (const place of files.flatMap((file) => file.places)) if (places.get(place.id)?.fatalOnly !== false) places.set(place.id, place)
  return [...places.values()].filter((place) => metersBetween(place, around) <= around.meters).sort((a, b) => b.records.length - a.records.length)
}

/** 選んだ範囲の「事故が多い場所」を読む。範囲が変わったら、前の範囲の内容は出さない */
export function useAccidentPlaces(area: AreaSelection, around: Around | null, index: AreaIndex | null): AccidentPlacesState & { retry: () => void } {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failedKey, setFailedKey] = useState('')
  const [attempt, setAttempt] = useState(0)
  const key = around ? `${around.latitude},${around.longitude},${around.meters}` : placeFilePath(area)
  const { prefecture, municipality } = area
  const { latitude, longitude, meters } = around ?? {}

  useEffect(() => {
    let current = true
    const isAround = latitude !== undefined && longitude !== undefined && meters !== undefined
    if (isAround && !index) return
    setFailedKey('')
    const loading = isAround
      ? loadAround(index!, { latitude, longitude, meters }).then((places) => ({ file: null, places }))
      : loadPlaceFile({ prefecture, municipality }).then((file) => ({ file, places: file.places }))
    loading.then(
      (result) => { if (current) setLoaded({ key, ...result }) },
      () => { if (current) setFailedKey(key) },
    )
    return () => { current = false }
  }, [key, attempt, index, latitude, longitude, meters, prefecture, municipality])

  const retry = useCallback(() => { setFailedKey(''); setAttempt((count) => count + 1) }, [])
  // 内容が同じあいだは同じものを返す(順位の計算や地図の描き直しを、描画のたびにしない)
  return useMemo(() => {
    if (loaded?.key === key) return { status: 'ready', file: loaded.file, places: loaded.places, retry }
    return { status: failedKey === key ? 'error' : 'loading', retry }
  }, [loaded, failedKey, key, retry])
}
