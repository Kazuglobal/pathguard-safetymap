'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { X } from 'lucide-react'

import { useAccidentPlaces, useAreaIndex, type Around } from '@/hooks/use-accident-places'
import { useCurrentLocation } from '@/hooks/use-current-location'
import { useEventCallback } from '@/hooks/use-event-callback'
import { areaName, isWholeCity, placeFilePath, type AreaSelection } from '@/lib/accidents/areas'
import { explorerPath, readExplorerState, type ExplorerState } from '@/lib/accidents/explorer-url'
import { conditionLabels, countText, listHeadline } from '@/lib/accidents/place-text'
import { ACCIDENT_PLACES_META, DEFAULT_FILTERS, metersBetween, rankPlaces, type AreaSummary, type PlaceFilters, type RankedPlace } from '@/lib/accidents/places'
import { trackEvent } from '@/lib/analytics'
import type { SchoolSearchResult } from '@/lib/school-search'
import { getStoredAccidentsArea, setStoredAccidentsArea } from '@/lib/user-region'
import { AreaPicker } from './area-picker'
import { FilterBar } from './filter-bar'
import { MapLoading } from './map-loading'
import { cardId, PlaceList } from './place-list'

const PlaceMap = dynamic(() => import('./place-map'), { ssr: false, loading: () => <div className="h-full bg-paper-deep" /> })

const { firstYear, lastYear, recentFrom, regionTop, minimum, radiusMeters } = ACCIDENT_PLACES_META
const FIRST_SHOWN = 10
const MORE = 20
const RADII = [{ meters: 500, label: '500m' }, { meters: 1000, label: '1km' }, { meters: 2000, label: '2km' }] as const
const NONE: readonly RankedPlace[] = []
const pill = 'inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-card px-4 font-bold text-forest-strong hover:bg-forest-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-strong'

interface Origin extends Around {
  /** 「現在地」「水戸市立五軒小学校」 */
  label: string
  /** 地図の上のしるしに書く短い名前 */
  mark: string
  /** 何回目の「まわり」か。同じ場所でもう一度選んだときも、地図をそこへ戻す */
  turn: number
}

/** 続けて操作しても前の選択が消えないように、描画を待たず、いまの URL から読む */
const currentState = (): ExplorerState => readExplorerState(new URLSearchParams(window.location.search))
const goTo = (state: ExplorerState, how: 'push' | 'replace') => window.history[how === 'push' ? 'pushState' : 'replaceState'](null, '', explorerPath(state))

/** カードを、地図のすぐ下(パソコンでは画面の上)に出す。scrollIntoView は、紹介ページの枠の中で開いたときに外のページまで動かすので使わない */
function revealCard(placeId: string) {
  const card = document.getElementById(cardId(placeId))
  if (!card) return
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const margin = Number.parseFloat(getComputedStyle(card).scrollMarginTop) || 0
  window.scrollTo({ top: card.getBoundingClientRect().top + window.scrollY - margin, behavior: still ? 'auto' : 'smooth' })
}

/** 「2019〜2025年・平日の朝7〜8時台・交差点だけ」 */
function conditions(filters: PlaceFilters): string {
  const where = filters.scope === 'intersection' ? '交差点だけ' : filters.scope === 'road' ? '交差点のほか' : ''
  const [when] = conditionLabels({ ...DEFAULT_FILTERS, time: filters.time })
  return [`${filters.period === 'recent' ? recentFrom : firstYear}〜${lastYear}年`, when, where].filter(Boolean).join('・')
}

/** その範囲の事故ぜんぶの件数(場所にまとめる前の、警察庁の記録の件数) */
function Summary({ summary }: { summary: AreaSummary }) {
  const parts = [['歩行者', summary.pedestrian], ['自転車', summary.bicycle], ['死亡事故', summary.fatal]] as const
  return (
    <p className="text-sm leading-6 tabular-nums">
      {summary.name}の{lastYear - firstYear + 1}年ぶんの事故（地域全体・絞り込み前） <b className="text-base">{countText(summary.total)}</b>
      <span className="text-ink-soft">(うち {parts.map(([label, count]) => `${label} ${countText(count)}`).join('・')})</span>
    </p>
  )
}

function Notice({ children }: { children: ReactNode }) {
  return <div className="space-y-3 rounded-2xl border border-border bg-card p-4 leading-7">{children}</div>
}

/** 町の交通事故が多い場所を、地図と一覧を並べて調べる */
export default function AccidentExplorer() {
  const params = useSearchParams()
  const state = useMemo(() => readExplorerState(params), [params])
  const { area } = state
  // 場所を開くと URL が変わるが、条件は同じなので、同じものとして扱う(一覧を最初の10か所へ戻さない・順位を数え直さない)
  const filterKey = JSON.stringify(state.filters)
  const filters = useMemo<PlaceFilters>(() => JSON.parse(filterKey), [filterKey])
  const [indexAttempt, setIndexAttempt] = useState(0)
  const { index, failed: indexFailed } = useAreaIndex(indexAttempt)
  const [origin, setOrigin] = useState<Origin | null>(null)
  // 現在地・学校のまわりで開いた場所は、URL に書かない。URL は計測にも送られ、家や学校の近くだと分かってしまう
  const [nearbyId, setNearbyId] = useState('')
  const placeId = origin ? nearbyId : state.placeId
  const turns = useRef(0)
  // いまの履歴が、「まわり」に入るときに足したものか。「やめる」のあとにまた入っても、同じ町の履歴を増やさない
  const steppedIn = useRef(false)
  // 「現在地」の答えを待っているか。待つ間に町や学校を選んだら、あとから届いた現在地で上書きしない
  const waiting = useRef(false)
  const [located, setLocated] = useState(false)
  const [pickerOpen, setPickerOpen] = useState<boolean | null>(area.prefecture ? false : null)
  const [shown, setShown] = useState(FIRST_SHOWN)
  const { location, isLoading: locating, error: locationError, requestLocation } = useCurrentLocation({ showErrorToast: false })
  const data = useAccidentPlaces(area, origin, index)
  const reveal = useRef(state.placeId)

  // はじめて開いたとき: URL に町がなければ、前に見た町(はじめてなら、紹介ページで選んだ「うちの町」)を開く。それもなければ、町を選ぶところを開いておく
  useEffect(() => {
    if (area.prefecture) return
    const { prefecture, town } = getStoredAccidentsArea()
    setPickerOpen(!prefecture)
    if (prefecture) goTo({ ...state, area: { prefecture, municipality: town } }, 'replace')
    // 開いた直後の1回だけ。あとで「全国」を選んだときに、前の町へ戻さない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 一覧にない町の番号(前の区の番号など)なら、その都道府県を開く
  useEffect(() => {
    if (index && area.municipality && !areaName(index, area)) goTo({ ...state, area: { ...area, municipality: '' }, placeId: '' }, 'replace')
  }, [index, area, state])

  const lookAround = useEventCallback((next: Omit<Origin, 'meters' | 'turn'>) => {
    // 「戻る」で、まわりを見る前の町へ帰れるようにする。URL には位置を書かない
    if (!steppedIn.current) goTo({ ...currentState(), placeId: '' }, 'push')
    steppedIn.current = true
    turns.current += 1
    setNearbyId('')
    setOrigin({ ...next, meters: 1000, turn: turns.current })
  })
  useEffect(() => {
    if (!location || !waiting.current) return
    waiting.current = false
    const [longitude, latitude] = location
    lookAround({ label: '現在地', mark: '現在地', latitude, longitude })
    setPickerOpen(false)
  }, [location, lookAround])
  const stopLocating = () => { waiting.current = false; setLocated(false) }

  // 「戻る」「進む」を押したら、「まわり」をやめて、その URL の町を出す
  useEffect(() => {
    const leave = () => { steppedIn.current = false; waiting.current = false; setLocated(false); setOrigin(null) }
    window.addEventListener('popstate', leave)
    return () => window.removeEventListener('popstate', leave)
  }, [])

  const ranked = useMemo(() => {
    if (data.status !== 'ready') return NONE
    const all = rankPlaces(data.places, filters)
    return data.file?.topOnly ? all.slice(0, regionTop) : all
  }, [data, filters])
  const chosen = ranked.find(({ place }) => place.id === placeId) ?? null
  const summary = data.status === 'ready' ? data.file?.summary ?? null : null
  const title = origin ? `${origin.label}のまわり` : summary?.name ?? areaName(index, area)
  // 1つの市区町村を見ているときだけ、その名前を場所の説明から省く
  const homeCode = !origin && summary && area.municipality && !isWholeCity(area.municipality) ? area.municipality : null
  const viewKey = data.status === 'ready' ? (origin ? `around-${origin.turn}-${origin.meters}` : placeFilePath(area)) : ''
  // 「まわり」を見ているときの、もよりの場所の町
  const nearestTown = useMemo(() => {
    if (!origin || data.status !== 'ready' || data.places.length === 0) return null
    return data.places.reduce((best, place) => (metersBetween(place, origin) < metersBetween(best, origin) ? place : best)).area
  }, [origin, data])

  useEffect(() => setShown(FIRST_SHOWN), [viewKey, filters])

  // 選んだ場所のカードを見せる。条件を変えて描き直しただけのときは動かさない
  const chosenId = chosen?.place.id ?? ''
  useEffect(() => {
    if (!chosenId || reveal.current !== chosenId) return
    reveal.current = ''
    revealCard(chosenId)
  }, [chosenId])

  const chooseArea = (next: AreaSelection) => {
    trackEvent('accidents_area') // どこを選んだかは、計測の項目には入れない
    stopLocating()
    steppedIn.current = false
    setOrigin(null)
    setStoredAccidentsArea({ prefecture: next.prefecture, town: next.municipality })
    goTo({ area: next, filters: currentState().filters, placeId: '' }, 'push')
  }
  const chooseSchool = ({ name, latitude, longitude }: SchoolSearchResult) => {
    trackEvent('accidents_school')
    stopLocating()
    lookAround({ label: name, mark: '学校', latitude, longitude })
  }
  const locate = () => {
    trackEvent('accidents_locate')
    waiting.current = true
    setLocated(true)
    requestLocation()
  }
  const changeFilters = (patch: Partial<PlaceFilters>) => {
    const now = currentState()
    const next = { ...now.filters, ...patch }
    trackEvent('accidents_filter', { participant: next.participant, time: next.time, period: next.period })
    goTo({ ...now, filters: next }, 'replace')
  }
  const showPlace = (id: string) => { if (origin) setNearbyId(id); else goTo({ ...currentState(), placeId: id }, 'replace') }
  const open = (id: string) => {
    trackEvent('accidents_place')
    reveal.current = id
    showPlace(id)
  }
  const toggle = (id: string) => { if (placeId === id) showPlace(''); else open(id) }

  const isFiltered = filterKey !== JSON.stringify(DEFAULT_FILTERS)
  const topOnly = data.status === 'ready' && data.file?.topOnly === true
  // 1件だけの場所も出しているか。いま並んでいる件数ではなく、もとの一覧に入れているかで決める
  const showsSingles = filters.fatalOnly || (data.status === 'ready' && (data.file?.includesSingles === true || data.places.some(({ records, fatalOnly }) => records.length === 1 && !fatalOnly)))
  const years = lastYear - firstYear + 1
  const spots = countText(ranked.length).replace('件', 'か所')
  const spotText = topOnly ? `件数の多い${spots}` : showsSingles ? spots : isFiltered ? `${years}年で${minimum}件以上起きた場所のうち、条件に合うのは${spots}` : `${minimum}件以上起きた場所 ${spots}`
  // ふだんは出していない、1件だけの死亡事故の場所。あることは伝えて、すぐ見られるようにする
  const hiddenFatal = useMemo(() => (data.status !== 'ready' || filters.fatalOnly || data.file?.topOnly ? 0 : rankPlaces(data.places.filter((place) => place.fatalOnly), { ...filters, fatalOnly: true }).length), [data, filters])
  // 前の町を確認するまで、選択欄の開閉で地図の位置を動かさない。
  if (pickerOpen === null) return <MapLoading />

  const fatalNote = hiddenFatal > 0 && (
    <p className="flex flex-wrap items-center justify-between gap-x-3 rounded-xl bg-paper-deep px-3 text-sm leading-6">
      <span className="py-2">{ranked.length > 0 && 'このほか、'}1件だけの死亡事故の場所が{hiddenFatal}か所あります。</span>
      <button type="button" className="min-h-11 font-bold text-forest-strong underline underline-offset-4" onClick={() => changeFilters({ fatalOnly: true })}>死亡事故だけを見る</button>
    </p>
  )

  return (
    <div className="mx-auto max-w-6xl px-4 lg:grid lg:grid-cols-[25rem_minmax(0,1fr)] lg:gap-x-5">
      <div className="space-y-3 pb-3 lg:col-start-1 lg:row-start-1">
        <AreaPicker
          index={index} area={area} title={title} chosen={Boolean(origin || area.prefecture)} open={pickerOpen} onOpenChange={setPickerOpen}
          onChooseArea={chooseArea} onChooseSchool={chooseSchool} onLocate={locate} locating={locating && located} locationError={located ? locationError?.message ?? null : null}
        />
        {indexFailed && <p role="alert" className="text-sm">市区町村の一覧を読み込めませんでした。<button type="button" className="ml-1 min-h-11 font-bold text-forest-strong underline" onClick={() => setIndexAttempt((count) => count + 1)}>もう一度読み込む</button></p>}
        {origin && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="まわりの広さ">
            {RADII.map(({ meters, label }) => (
              <button key={meters} type="button" aria-pressed={origin.meters === meters} onClick={() => setOrigin({ ...origin, meters })} className={`min-h-11 rounded-full border px-3 text-sm ${origin.meters === meters ? 'border-forest-strong bg-forest-strong font-bold text-white' : 'border-border bg-card'}`}>{label}</button>
            ))}
            <button type="button" onClick={() => { stopLocating(); setOrigin(null) }} className="ml-auto inline-flex min-h-11 items-center gap-1 text-sm font-bold text-forest-strong"><X aria-hidden="true" className="size-4" />まわりを見るのをやめる</button>
          </div>
        )}
        <FilterBar filters={filters} onChange={changeFilters} />
        <aside aria-label="事故データの読み方" className="rounded-xl border border-border bg-card px-3 py-2.5 text-sm leading-6">
          <p className="font-bold text-ink">過去の事故件数を表示しています</p>
          <dl className="mt-1 space-y-1 text-ink-soft">
            <div className="flex flex-wrap items-baseline gap-x-2"><dt className="font-bold text-ink">交通量あたりの事故率</dt><dd>未算出</dd></div>
            <div className="flex flex-wrap items-baseline gap-x-2"><dt className="font-bold text-ink">実際の通学中の事故</dt><dd>このデータでは特定できません</dd></div>
          </dl>
          <p className="mt-1 text-ink-soft">番号と色は件数の目安です。交通量の違いを反映した危険度ではなく、件数が少なくても安全とは限りません。学校周辺や登下校時間帯の事故には、通学以外の事故も含まれます。</p>
        </aside>
      </div>

      <section aria-label="地図" hidden={data.status === 'error'} className="sticky top-0 z-20 -mx-4 h-[37svh] max-h-[24rem] min-h-[14.5rem] [@media(max-height:30rem)]:static shadow-tanken-card lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mx-0 lg:h-[calc(100dvh-2rem)] lg:max-h-[60rem] lg:self-start lg:overflow-hidden lg:rounded-2xl lg:border lg:border-border">
        <PlaceMap ranked={ranked} chosen={chosen} around={origin} viewKey={viewKey} onChoose={open} />
      </section>

      <section aria-labelledby="place-list-title" className="space-y-3 pt-4 lg:col-start-1 lg:row-start-2 lg:pt-0">
        <div>
          <h2 id="place-list-title" className="text-xl font-bold leading-snug">{listHeadline(title || 'この町', filters, ranked[0]?.count ?? 0)}</h2>
          <p className="mt-0.5 text-sm text-ink-soft" aria-live="polite">
            {conditions(filters)}
            {ranked.length > 0 && `・${spotText}`}
          </p>
          {summary && <Summary summary={summary} />}
        </div>
        {data.status === 'loading' && (
          <div role="status">
            <span className="sr-only">読み込み中…</span>
            {[0, 1, 2, 3].map((row) => <div key={row} aria-hidden="true" className="mb-2 h-[5.25rem] animate-pulse rounded-2xl bg-paper-deep motion-reduce:animate-none" />)}
          </div>
        )}
        {data.status === 'error' && (
          <div role="alert"><Notice><p>読み込めませんでした。通信のようすを確かめて、もう一度お試しください。</p><button type="button" className={pill} onClick={data.retry}>もう一度読み込む</button></Notice></div>
        )}
        {data.status === 'ready' && (
          <>
            {data.file?.includesSingles && ranked.length > 0 && !filters.fatalOnly && <p className="rounded-xl bg-forest-soft px-3 py-2 text-sm leading-6">事故が少ない町なので、1件だけの場所も出しています。</p>}
            {/* 「まわり」には町ぜんたいの件数が出ないので、死亡事故があることを一覧より先に伝える */}
            {origin && ranked.length > 0 && fatalNote}
            {ranked.length > 0 && <PlaceList ranked={ranked} shown={shown} chosen={chosen} onMore={() => setShown((count) => count + MORE)} filters={filters} homeCode={homeCode} around={origin} onToggle={toggle} />}
            {ranked.length === 0 && (
              <Notice>
                {isFiltered
                  ? <><p>この条件に合う事故は、一覧の場所の中にはありませんでした。</p><button type="button" className={pill} onClick={() => goTo({ ...state, filters: DEFAULT_FILTERS }, 'replace')}>条件をもどす</button></>
                  : <p>{title}には、同じ場所(半径{radiusMeters}m以内)で{years}年に{minimum}件以上の事故が起きたところはありません。</p>}
              </Notice>
            )}
            {!(origin && ranked.length > 0) && fatalNote}
            {origin && nearestTown && <button type="button" className={`${pill} w-full`} onClick={() => chooseArea({ prefecture: nearestTown.code.slice(0, 2), municipality: nearestTown.code })}>{nearestTown.name}ぜんたいを見る</button>}
            {ranked.length > 0 && (
              <p className="text-sm leading-6 text-ink-soft">
                {topOnly && <>{title}は、件数の多い{regionTop}か所までを出しています(同じ件数なら、条件をつけない件数が多い方を先にしています)。市区町村を選ぶと、残りの場所も見られます。</>}
                {!showsSingles && <>{years}年で1件しか事故がない場所は出していません。</>}
                番号は事故件数の順に地図と合わせたものです。同じ件数の場所に、順位上の差はありません。
              </p>
            )}
          </>
        )}
      </section>
    </div>
  )
}
