'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, ExternalLink, Footprints, MapPinned, Share2 } from 'lucide-react'

import { placeSharePath } from '@/lib/accidents/explorer-url'
import { conditionLabels, countText, placeStats, placeTitle, walkingTips } from '@/lib/accidents/place-text'
import { ACCIDENT_PLACES_META, countsWeekdaysOnly, DEFAULT_FILTERS, matchingRecords, type AccidentPlace, type PlaceFilters } from '@/lib/accidents/places'
import { trackEvent } from '@/lib/analytics'
import { HourChart, YearChart } from './count-charts'

const action = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-bold text-ink hover:bg-forest-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-strong'
const { firstYear, lastYear, recentFrom, radiusMeters } = ACCIDENT_PLACES_META

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index)

/** 1つの場所のくわしい件数。一覧のカードの中と、「事故の再生」で開く。circleOnMap は、地図にこの場所の円(半径30m)を出しているか */
export function PlaceDetail({ place, filters, circleOnMap = true }: { place: AccidentPlace; filters: PlaceFilters; circleOnMap?: boolean }) {
  const [shared, setShared] = useState<'idle' | 'copied' | 'failed'>('idle')
  const stats = useMemo(() => placeStats(matchingRecords(place, filters), range(filters.period === 'recent' ? recentFrom : firstYear, lastYear)), [place, filters])
  // ヒントは、条件で絞る前のすべての事故から言う(絞ったあとの件数を、その場所の事実のように書かない)
  const conditions = conditionLabels(filters)
  const isFiltered = conditions.length > 0
  const weekdays = countsWeekdaysOnly(filters.time)
  const tips = useMemo(() => walkingTips(place, placeStats(matchingRecords(place, DEFAULT_FILTERS), []), isFiltered), [place, isFiltered])
  const facts: readonly [string, number][] = [
    // 時間で絞っているときは、登下校の時間の件数に意味がない
    ...(filters.time === 'all' ? [['登下校(平日)', stats.school] as [string, number]] : []),
    // 登校・下校で絞っているときは、すべて平日
    ...(weekdays ? [] : [['平日', stats.weekday] as [string, number]]), ['暗い時間', stats.dark], ['雨の日', stats.rain],
    ['信号のある所', stats.signal], ['死亡事故', stats.fatal],
  ]

  const shareUrl = () => new URL(placeSharePath(place), window.location.origin).href
  const share = async () => {
    const url = shareUrl()
    trackEvent('accidents_share')
    try {
      if (navigator.share) await navigator.share({ title: `${placeTitle(place)}の交通事故`, url })
      else { await navigator.clipboard.writeText(url); setShared('copied') }
    } catch (error) {
      // 送る先を選ぶ画面を閉じただけなら、何も出さない
      if (!(error instanceof DOMException && error.name === 'AbortError')) setShared('failed')
    }
  }

  // 外部リンクにすると、GA4 の自動の計測がリンク先(この場所の座標)を送るので、ボタンから開く
  const openStreetView = () => {
    trackEvent('accidents_street_view')
    window.open(`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${place.latitude},${place.longitude}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="space-y-5 pt-4">
      {isFiltered && (
        <p className="rounded-xl bg-paper-deep px-3 py-2 text-sm leading-6">いまの条件({conditions.join('・')})に合う<b>{countText(stats.total)}</b>の内訳です。この場所の事故は、ぜんぶで{countText(place.records.length)}あります。</p>
      )}
      <HourChart byHour={stats.byHour} weekdays={weekdays} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[15px] sm:grid-cols-3 lg:grid-cols-2">
        {facts.map(([label, count]) => (
          <div key={label} className="flex items-baseline justify-between gap-2 border-b border-dotted border-border pb-1">
            <dt>{label}</dt><dd className="font-bold tabular-nums">{countText(count)}</dd>
          </div>
        ))}
      </dl>
      <YearChart byYear={stats.byYear} />
      <div className="rounded-xl bg-sun-soft p-3">
        <p className="flex items-center gap-1.5 font-bold"><Footprints aria-hidden="true" className="size-5" />歩くときのヒント</p>
        <ul className="mt-1 list-disc space-y-1 pl-6 leading-7">{tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={action} onClick={openStreetView}>
          <ExternalLink aria-hidden="true" className="size-4" />まわりの写真を見る<span className="sr-only">(Googleマップを新しいタブで開きます)</span>
        </button>
        <button type="button" className={action} onClick={() => void share()}>
          {shared === 'copied' ? <Check aria-hidden="true" className="size-4" /> : <Share2 aria-hidden="true" className="size-4" />}{shared === 'copied' ? 'リンクをコピーしました' : '家族に送る'}
        </button>
        <Link className={`${action} border-forest-strong text-forest-strong`} href="/map" prefetch={false} onClick={() => trackEvent('accidents_open_app')}>
          <MapPinned aria-hidden="true" className="size-4" />アプリの地図をひらく(要ログイン)
        </Link>
      </div>
      {shared === 'failed' && (
        <div role="alert" className="space-y-1 text-sm">
          <p>送れませんでした。下のリンクをコピーして送ってください。</p>
          <input readOnly aria-label="この場所のリンク" value={shareUrl()} onFocus={(event) => event.target.select()} className="min-h-11 w-full rounded-xl border border-border bg-card px-3 text-base text-ink" />
        </div>
      )}
      <p className="text-sm leading-6 text-ink-soft">{circleOnMap ? `地図の点線の円(半径${radiusMeters}m)の中` : `この場所の中心から半径${radiusMeters}m以内`}で起きた事故です。すぐ近くの別の場所に入れた事故は、ここには数えていません。</p>
    </div>
  )
}
