// 地図のデータを更新した後に、リポジトリのルートで実行する。
// pnpm exec tsx scripts/accidents/places/intersections.ts
// 全地域の地図ファイルを本番のサーバーに組み込まず、統計表に必要な行だけを保存する。
import { readFileSync, writeFileSync } from 'node:fs'
import { placeSubtitle, placeTitle } from '@/lib/accidents/place-text'
import { ACCIDENT_PLACES_META, DEFAULT_FILTERS, matchingRecords, parsePlaceFile, rankPlaces } from '@/lib/accidents/places'
import { ACCIDENT_PREFECTURES } from '@/lib/accidents/prefectures'

const filters = { ...DEFAULT_FILTERS, scope: 'intersection' } as const
const regions = ['jp', ...ACCIDENT_PREFECTURES.map(region => region.code)]

function intersections(code: string) {
  const raw = readFileSync(`public/data/accidents/regions/${code}.json`, 'utf8')
  const file = parsePlaceFile(JSON.parse(raw))
  if (file.summary.code !== code || !file.topOnly) throw new Error(`地図の地域が一致しません ${code}`)
  const ranked = rankPlaces(file.places, filters)
  if (ranked.length < 3) throw new Error(`交差点の候補が足りません ${code}`)
  const rows = ranked.filter(item => item.count >= ranked[2].count)
  // 地域ファイルには条件ごとの上位しかない。末尾まで同数なら掲載漏れの可能性がある。
  if (rows.length >= ACCIDENT_PLACES_META.regionTop) throw new Error(`同数の交差点を確認してください ${code}`)
  return rows.map(({ place, count }) => ({
    id: place.id,
    prefecture: place.area.code.slice(0, 2),
    title: placeTitle(place),
    subtitle: placeSubtitle(place),
    all: count,
    morning: matchingRecords(place, { ...filters, time: 'morning' }).length,
    afternoon: matchingRecords(place, { ...filters, time: 'afternoon' }).length,
  }))
}

const rows = regions.map(code => `  "${code}": ${JSON.stringify(intersections(code))}`)
writeFileSync('lib/data/accident-intersections.json', `{\n${rows.join(',\n')}\n}\n`)
