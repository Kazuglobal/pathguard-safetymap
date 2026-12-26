import { TOWN_PREFECTURES } from '@/lib/lp-town'

export const ACCIDENT_SOURCE = 'https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html'

export const ACCIDENT_PREFECTURES = TOWN_PREFECTURES.map(({ code, name }) => ({
  code,
  name,
  path: `/accidents/prefectures/${code}`,
}))
