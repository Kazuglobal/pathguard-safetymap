'use client'

import { ChevronDown } from 'lucide-react'

import { borderLabel, countText, placeSubtitle, placeTitle, roughMeters } from '@/lib/accidents/place-text'
import { matchingRecords, metersBetween, type PlaceFilters, type RankedPlace } from '@/lib/accidents/places'
import { HOTSPOT_TIER_COLORS, hotspotTier } from '@/lib/traffic-accident/hotspot-presentation'
import type { Around } from '@/hooks/use-accident-places'
import { PlaceDetail } from './place-detail'

/** カードの id は、一覧の順番で付ける。場所の番号は座標なので、画面の部品に書くと、エラーの記録に現在地のまわりの場所が残る */
export const cardId = (number: number) => `place-${number}`

interface PlaceCardProps {
  ranked: RankedPlace
  filters: PlaceFilters
  open: boolean
  homeCode: string | null
  around: Around | null
  onToggle: (id: string) => void
}

function PlaceCard({ ranked: { place, count, number }, filters, open, homeCode, around, onToggle }: PlaceCardProps) {
  const records = matchingRecords(place, filters)
  const walk = records.filter(({ pedestrian }) => pedestrian).length
  const bike = records.filter(({ bicycle }) => bicycle).length
  const fatal = records.filter((record) => record.fatal).length
  const tags = [
    filters.participant !== 'pedestrian' && walk > 0 && `歩行者 ${walk}`,
    filters.participant !== 'bicycle' && bike > 0 && `自転車 ${bike}`,
    !filters.fatalOnly && fatal > 0 && `死亡事故 ${fatal}`,
  ].filter((tag): tag is string => Boolean(tag))
  const subtitle = placeSubtitle(place, homeCode)
  const border = borderLabel(place)
  const panel = `${cardId(number)}-detail`
  return (
    <li id={cardId(number)} className={`scroll-mt-[calc(max(14.5rem,37svh)+0.6rem)] rounded-2xl border bg-card lg:scroll-mt-4 [@media(max-height:30rem)]:scroll-mt-2 ${open ? 'border-safety shadow-tanken-card' : 'border-border'}`}>
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => onToggle(place.id)} className="flex w-full items-start gap-3 rounded-2xl p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-strong">
        <span aria-hidden="true" className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-[15px] font-bold tabular-nums" style={{ border: `3.5px solid ${HOTSPOT_TIER_COLORS[hotspotTier(count)]}` }}>{number}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-bold leading-snug"><span className="sr-only">{number}番目 </span>{placeTitle(place)}</span>
          {(subtitle || border) && <span className="mt-0.5 block text-sm leading-snug text-ink-soft">{[subtitle, border].filter(Boolean).join('・')}</span>}
          {(tags.length > 0 || around) && (
            <span className="mt-1.5 flex flex-wrap gap-1.5 text-sm">
              {around && <span className="rounded-md bg-forest-soft px-2 py-0.5 text-forest-strong">ここから{roughMeters(metersBetween(place, around))}</span>}
              {tags.map((tag) => <span key={tag} className="rounded-md bg-paper-deep px-2 py-0.5 tabular-nums">{tag}</span>)}
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1 self-center">
          <span className="text-2xl font-bold tabular-nums">{count.toLocaleString('ja-JP')}<span className="ml-0.5 text-sm">件</span></span>
          <ChevronDown aria-hidden="true" className={`size-5 text-ink-soft transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>
      <div id={panel} hidden={!open} className="border-t border-border px-3 pb-4">{open && <PlaceDetail place={place} filters={filters} />}</div>
    </li>
  )
}

interface PlaceListProps extends Omit<PlaceCardProps, 'ranked' | 'open'> {
  ranked: readonly RankedPlace[]
  /** いまの一覧に出す数 */
  shown: number
  chosen: RankedPlace | null
  onMore: () => void
}

export function PlaceList({ ranked, shown, chosen, onMore, ...card }: PlaceListProps) {
  const listed = ranked.slice(0, shown)
  // 地図で選んだ場所が、一覧のまだ出していないところにあるときは、一覧の上に出す
  const apart = chosen && chosen.number > shown ? chosen : null
  const rest = ranked.length - listed.length
  return (
    <>
      {apart && (
        <div className="mb-4">
          <p className="mb-1.5 text-sm font-bold">地図で選んだ場所</p>
          <ul><PlaceCard {...card} ranked={apart} open /></ul>
        </div>
      )}
      <ol className="space-y-2">
        {listed.map((item) => <PlaceCard key={item.place.id} {...card} ranked={item} open={item.place.id === chosen?.place.id} />)}
      </ol>
      {rest > 0 && (
        <button type="button" onClick={onMore} className="mt-3 min-h-12 w-full rounded-full border border-forest-strong bg-card font-bold text-forest-strong hover:bg-forest-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-strong">
          もっと見る<span className="ml-1 text-sm font-normal">(あと{countText(rest).replace('件', 'か所')})</span>
        </button>
      )}
    </>
  )
}
