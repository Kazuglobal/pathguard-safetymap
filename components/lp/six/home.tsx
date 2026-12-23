"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { DEFAULT_GRADE, isGradeKey, type GradeKey } from "@/lib/lp-kid"
import { fetchPrefectureHours, type PrefectureHours } from "@/lib/lp-town"
import { EMPTY_LP_TOWN, getStoredLpTown, setStoredLpTown, type LpTownSelection } from "@/lib/user-region"

const GRADE_STORAGE_KEY = "pathguardian:lp-grade:v1"

export type HoursStatus = "idle" | "loading" | "ready" | "error"

export interface LpHome {
  /** うちの子の学年。選ぶまでは1年生を見せる */
  grade: GradeKey
  chooseGrade: (grade: GradeKey) => void
  /** うちの町 */
  region: LpTownSelection
  chooseRegion: (region: LpTownSelection) => void
  /** 選んだ都道府県の件数。別の県を選んで読んでいる間は前の県のものが残り、読めなければ null */
  hours: PrefectureHours | null
  hoursStatus: HoursStatus
  retryHours: () => void
}

const NOTHING = () => undefined
const LpHomeContext = createContext<LpHome>({
  grade: DEFAULT_GRADE,
  chooseGrade: NOTHING,
  region: EMPTY_LP_TOWN,
  chooseRegion: NOTHING,
  hours: null,
  hoursStatus: "idle",
  retryHours: NOTHING,
})

export const useLpHome = () => useContext(LpHomeContext)

const storedGrade = (): GradeKey | null => {
  try {
    const value = window.localStorage.getItem(GRADE_STORAGE_KEY)
    return isGradeKey(value) ? value : null
  } catch {
    return null
  }
}

/** 紹介HPの中で選んだ「うちの子の学年」と「うちの町」を、どの場面でも使えるようにする。端末の中にだけ残す */
export function LpHomeProvider({ children }: { children: ReactNode }) {
  const [grade, setGrade] = useState<GradeKey | null>(null)
  const [region, setRegion] = useState<LpTownSelection>(EMPTY_LP_TOWN)
  const [hours, setHours] = useState<PrefectureHours | null>(null)
  const [hoursStatus, setHoursStatus] = useState<HoursStatus>("idle")
  const [attempt, setAttempt] = useState(0)

  // 前に選んだものを読み戻す(サーバーの画面と食い違わないように、表示のあとで)
  useEffect(() => {
    setGrade(storedGrade())
    setRegion(getStoredLpTown())
  }, [])

  const { prefecture } = region
  useEffect(() => {
    if (!prefecture) {
      setHours(null)
      setHoursStatus("idle")
      return
    }
    const abort = new AbortController()
    setHoursStatus("loading")
    fetchPrefectureHours(prefecture, abort.signal)
      .then((loaded) => {
        if (abort.signal.aborted) return
        setHours(loaded)
        setHoursStatus("ready")
      })
      .catch(() => {
        if (abort.signal.aborted) return
        // 前に選んだ県の件数を、いま選んでいる県のもののように残さない(全国に戻る)
        setHours(null)
        setHoursStatus("error")
      })
    return () => abort.abort()
  }, [prefecture, attempt])

  const chooseGrade = useCallback((next: GradeKey) => {
    setGrade(next)
    try {
      window.localStorage.setItem(GRADE_STORAGE_KEY, next)
    } catch {
      // 保存できない環境では、このページを見ている間だけ覚える
    }
  }, [])
  const chooseRegion = useCallback((next: LpTownSelection) => {
    setRegion(next)
    setStoredLpTown(next)
  }, [])
  const retryHours = useCallback(() => setAttempt((count) => count + 1), [])

  const value = useMemo<LpHome>(
    () => ({ grade: grade ?? DEFAULT_GRADE, chooseGrade, region, chooseRegion, hours, hoursStatus, retryHours }),
    [grade, chooseGrade, region, chooseRegion, hours, hoursStatus, retryHours],
  )
  return <LpHomeContext.Provider value={value}>{children}</LpHomeContext.Provider>
}
