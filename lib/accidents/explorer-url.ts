// /accidents の URL と、画面の選択の行き来。紹介ページ(lib/lp-town.ts)や、前から共有されているリンクの書き方をそのまま使う。
// 現在地や学校の位置は、家や子どもの手がかりになるので URL に入れない。

import type { AreaSelection } from './areas'
import { ACCIDENT_PLACES_META, DEFAULT_FILTERS, TIME_SLOTS, type AccidentPlace, type PlaceFilters } from './places'

export interface ExplorerState {
  area: AreaSelection
  filters: PlaceFilters
  placeId: string
}

const PLACE_ID = /^\d{6,7}-\d{7,8}$/

function oneOf<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

/** 知らない値は、条件なしとして読む(古いリンクや書きまちがいでも、画面は開く) */
export function readExplorerState(params: { get: (key: string) => string | null }): ExplorerState {
  const prefecture = /^(0[1-9]|[1-3]\d|4[0-7])$/.test(params.get('prefecture') ?? '') ? params.get('prefecture')! : ''
  const town = params.get('municipality') ?? ''
  const municipality = prefecture && /^\d{5}$/.test(town) && town.startsWith(prefecture) ? town : ''
  // 前の版の「開始年」。最近の年だけを見ていたリンクは「最近3年」で開く
  const recent = params.get('period') === 'recent' || Number(params.get('from')) >= ACCIDENT_PLACES_META.recentFrom
  const placeId = params.get('place') ?? ''
  return {
    area: { prefecture, municipality },
    filters: {
      participant: oneOf(params.get('participant'), ['all', 'pedestrian', 'bicycle'] as const, DEFAULT_FILTERS.participant),
      time: oneOf(params.get('time'), TIME_SLOTS.map(({ key }) => key), DEFAULT_FILTERS.time),
      period: recent ? 'recent' : 'all',
      fatalOnly: params.get('severity') === 'fatal',
      scope: oneOf(params.get('kind'), ['all', 'intersection', 'road'] as const, DEFAULT_FILTERS.scope),
    },
    placeId: PLACE_ID.test(placeId) ? placeId : '',
  }
}

export function explorerPath({ area, filters, placeId }: ExplorerState): string {
  const params = new URLSearchParams()
  if (area.prefecture) params.set('prefecture', area.prefecture)
  if (area.prefecture && area.municipality) params.set('municipality', area.municipality)
  if (filters.participant !== 'all') params.set('participant', filters.participant)
  if (filters.time !== 'all') params.set('time', filters.time)
  if (filters.period !== 'all') params.set('period', filters.period)
  if (filters.fatalOnly) params.set('severity', 'fatal')
  if (filters.scope !== 'all') params.set('kind', filters.scope)
  if (placeId) params.set('place', placeId)
  const search = params.toString()
  return search ? `/accidents?${search}` : '/accidents'
}

/** 1つの場所を人に送るときの URL。「死亡事故だけ」のときにだけ出る場所は、その条件も付けて、受けた人の画面でも開くようにする */
export function placeSharePath({ id, listedIn, fatalOnly }: AccidentPlace): string {
  return explorerPath({ area: { prefecture: listedIn.slice(0, 2), municipality: listedIn }, filters: { ...DEFAULT_FILTERS, fatalOnly }, placeId: id })
}
