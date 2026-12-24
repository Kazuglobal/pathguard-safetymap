'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { X } from 'lucide-react'

import { useAccidentPlaces, useAreaIndex, type Around } from '@/hooks/use-accident-places'
import { useCurrentLocation } from '@/hooks/use-current-location'
import { areaName, isWholeCity, placeFilePath, type AreaSelection } from '@/lib/accidents/areas'
import { explorerPath, readExplorerState, type ExplorerState } from '@/lib/accidents/explorer-url'
import { countText } from '@/lib/accidents/place-text'
import { ACCIDENT_PLACES_META, DEFAULT_FILTERS, metersBetween, rankPlaces, TIME_SLOTS, type AreaSummary, type PlaceFilters, type RankedPlace } from '@/lib/accidents/places'
import { trackEvent } from '@/lib/analytics'
import type { SchoolSearchResult } from '@/lib/school-search'
import { getStoredLpTown, setStoredLpTown } from '@/lib/user-region'
import { AreaPicker } from './area-picker'
import { FilterBar } from './filter-bar'
import { cardId, PlaceList } from './place-list'

const PlaceMap = dynamic(() => import('./place-map'), { ssr: false, loading: () => <div className="h-full bg-paper-deep" /> })

const { firstYear, lastYear, recentFrom, regionTop, minimum, radiusMeters } = ACCIDENT_PLACES_META
const FIRST_SHOWN = 10
const MORE = 20
const RADII = [{ meters: 500, label: '500m' }, { meters: 1000, label: '1km' }, { meters: 2000, label: '2km' }] as const
const NONE: readonly RankedPlace[] = []
const pill = 'inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-card px-4 font-bold text-forest-strong hover:bg-forest-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-strong'

type Origin = Around & { label: string }

const goTo = (state: ExplorerState, how: 'push' | 'replace') => window.history[how === 'push' ? 'pushState' : 'replaceState'](null, '', explorerPath(state))

function headline(title: string, { participant, fatalOnly }: PlaceFilters): string {
  const who = participant === 'pedestrian' ? '歩行者の' : participant === 'bicycle' ? '自転車の' : ''
  return `${title}で${who}${fatalOnly ? '死亡事故' : '事故'}が多い場所`
}

function conditions({ time, period, scope }: PlaceFilters): string {
  const slot = time === 'all' ? '' : TIME_SLOTS.find(({ key }) => key === time)?.hours
  const where = scope === 'intersection' ? '交差点だけ' : scope === 'road' ? '交差点のほか' : ''
  return [`${period === 'recent' ? recentFrom : firstYear}〜${lastYear}年`, slot, where].filter(Boolean).join('・')
}

/** その範囲の事故ぜんぶの件数(場所にまとめる前の、警察庁の記録の件数) */
function Summary({ summary }: { summary: AreaSummary }) {
  const parts = [['歩行者', summary.pedestrian], ['自転車', summary.bicycle], ['死亡事故', summary.fatal]] as const
  return (
    <p className="text-sm leading-6 tabular-nums">
      {summary.name}の事故ぜんぶ <b className="text-base">{countText(summary.total)}</b>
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
  const [pickerOpen, setPickerOpen] = useState(false)
  const [shown, setShown] = useState(FIRST_SHOWN)
  const { location, isLoading: locating, error: locationError, requestLocation } = useCurrentLocation({ showErrorToast: false })
  const data = useAccidentPlaces(area, origin, index)
  const reveal = useRef(state.placeId)

  // はじめて開いたとき: URL に町がなければ、前に選んだ「うちの町」を開く。それもなければ、町を選ぶところを開いておく
  useEffect(() => {
    if (area.prefecture) return
    const { prefecture, town } = getStoredLpTown()
    if (prefecture) goTo({ ...state, area: { prefecture, municipality: town } }, 'replace')
    else setPickerOpen(true)
    // 開いた直後の1回だけ。あとで「全国」を選んだときに、前の町へ戻さない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 一覧にない町の番号(前の区の番号など)なら、その都道府県を開く
  useEffect(() => {
    if (index && area.municipality && !areaName(index, area)) goTo({ ...state, area: { ...area, municipality: '' }, placeId: '' }, 'replace')
  }, [index, area, state])

  const lookAround = useCallback((next: Omit<Origin, 'meters'>) => {
    setNearbyId('')
    setOrigin({ ...next, meters: 1000 })
  }, [])
  useEffect(() => {
    if (!location) return
    const [longitude, latitude] = location
    lookAround({ label: '現在地', latitude, longitude })
    setPickerOpen(false)
  }, [location, lookAround])

  // 「戻る」「進む」を押したら、「まわり」をやめて、その URL の町を出す
  useEffect(() => {
    const leave = () => setOrigin(null)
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
  const viewKey = data.status === 'ready' ? (origin ? `${origin.latitude},${origin.longitude},${origin.meters}` : placeFilePath(area)) : ''
  // 「まわり」を見ているときの、もよりの場所の町
  const nearestTown = useMemo(() => {
    if (!origin || data.status !== 'ready' || data.places.length === 0) return null
    return data.places.reduce((best, place) => (metersBetween(place, origin) < metersBetween(best, origin) ? place : best)).area
  }, [origin, data])

  useEffect(() => setShown(FIRST_SHOWN), [viewKey, filters])

  // 選んだ場所のカードを、地図のすぐ下(パソコンでは画面の上)に出す。条件を変えて描き直しただけのときは動かさない
  const chosenId = chosen?.place.id ?? ''
  useEffect(() => {
    if (!chosenId || reveal.current !== chosenId) return
    reveal.current = ''
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById(cardId(chosenId))?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' })
  }, [chosenId])

  const chooseArea = (next: AreaSelection) => {
    trackEvent('accidents_area') // どこを選んだかは送らない(紹介ページの「うちの町」と同じ)
    setOrigin(null)
    setStoredLpTown({ prefecture: next.prefecture, town: next.municipality })
    goTo({ area: next, filters, placeId: '' }, 'push')
  }
  const chooseSchool = ({ name, latitude, longitude }: SchoolSearchResult) => {
    trackEvent('accidents_school')
    lookAround({ label: name, latitude, longitude })
  }
  const locate = () => { trackEvent('accidents_locate'); requestLocation() }
  const changeFilters = (patch: Partial<PlaceFilters>) => {
    const next = { ...filters, ...patch }
    trackEvent('accidents_filter', { participant: next.participant, time: next.time, period: next.period })
    goTo({ ...state, filters: next }, 'replace')
  }
  const showPlace = (id: string) => { if (origin) setNearbyId(id); else goTo({ ...state, placeId: id }, 'replace') }
  const open = (id: string) => {
    trackEvent('accidents_place')
    reveal.current = id
    showPlace(id)
  }
  const toggle = (id: string) => { if (placeId === id) showPlace(''); else open(id) }

  return (
    <div className="mx-auto max-w-6xl px-4 lg:grid lg:grid-cols-[25rem_minmax(0,1fr)] lg:gap-x-5">
      <div className="space-y-3 pb-3 lg:col-start-1 lg:row-start-1">
        <AreaPicker
          index={index} area={area} title={title} chosen={Boolean(origin || area.prefecture)} open={pickerOpen} onOpenChange={setPickerOpen}
          onChooseArea={chooseArea} onChooseSchool={chooseSchool} onLocate={locate} locating={locating} locationError={locationError?.message ?? null}
        />
        {indexFailed && <p role="alert" className="text-sm">市区町村の一覧を読み込めませんでした。<button type="button" className="ml-1 min-h-11 font-bold text-forest-strong underline" onClick={() => setIndexAttempt((count) => count + 1)}>もう一度読み込む</button></p>}
        {origin && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="まわりの広さ">
            {RADII.map(({ meters, label }) => (
              <button key={meters} type="button" aria-pressed={origin.meters === meters} onClick={() => setOrigin({ ...origin, meters })} className={`min-h-11 rounded-full border px-3 text-sm ${origin.meters === meters ? 'border-forest-strong bg-forest-strong font-bold text-white' : 'border-border bg-card'}`}>{label}</button>
            ))}
            <button type="button" onClick={() => setOrigin(null)} className="ml-auto inline-flex min-h-11 items-center gap-1 text-sm font-bold text-forest-strong"><X aria-hidden="true" className="size-4" />まわりを見るのをやめる</button>
          </div>
        )}
        <FilterBar filters={filters} onChange={changeFilters} />
      </div>

      <section aria-label="地図" hidden={data.status === 'error'} className="sticky top-0 z-20 -mx-4 h-[37svh] max-h-[24rem] min-h-[14.5rem] shadow-tanken-card lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mx-0 lg:h-[calc(100dvh-2rem)] lg:max-h-[60rem] lg:self-start lg:overflow-hidden lg:rounded-2xl lg:border lg:border-border">
        <PlaceMap ranked={ranked} chosen={chosen} around={origin} viewKey={viewKey} onChoose={open} />
      </section>

      <section aria-labelledby="place-list-title" className="space-y-3 pt-4 lg:col-start-1 lg:row-start-2 lg:pt-0">
        <div>
          <h2 id="place-list-title" className="text-xl font-bold leading-snug">{headline(title || 'この町', filters)}</h2>
          <p className="mt-0.5 text-sm text-ink-soft" aria-live="polite">
            {conditions(filters)}
            {data.status === 'ready' && ranked.length > 0 && `・${data.file?.topOnly ? '上位' : ''}${countText(ranked.length).replace('件', 'か所')}`}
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
            {data.file?.includesSingles && ranked.length > 0 && <p className="rounded-xl bg-forest-soft px-3 py-2 text-sm leading-6">事故が少ない町なので、1件だけの場所も出しています。</p>}
            {ranked.length > 0 && <PlaceList ranked={ranked} shown={shown} chosen={chosen} onMore={() => setShown((count) => count + MORE)} filters={filters} homeCode={homeCode} around={origin} onToggle={toggle} />}
            {ranked.length === 0 && (
              <Notice>
                {data.places.length > 0
                  ? <><p>この条件に合う事故は、一覧の場所の中にはありませんでした。</p><button type="button" className={pill} onClick={() => goTo({ ...state, filters: DEFAULT_FILTERS }, 'replace')}>条件をもどす</button></>
                  : <p>{title}には、同じ場所(半径{radiusMeters}m以内)で{minimum}件以上の事故が起きたところはありません。</p>}
              </Notice>
            )}
            {origin && nearestTown && <button type="button" className={`${pill} w-full`} onClick={() => chooseArea({ prefecture: nearestTown.code.slice(0, 2), municipality: nearestTown.code })}>{nearestTown.name}ぜんたいを見る</button>}
            {data.file?.topOnly && <p className="text-sm leading-6 text-ink-soft">{title}は、件数の多い{regionTop}か所までを出しています。市区町村を選ぶと、{minimum}件以上の場所をすべて見られます。</p>}
          </>
        )}
      </section>
    </div>
  )
}
