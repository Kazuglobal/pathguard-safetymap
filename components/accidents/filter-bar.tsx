'use client'

import { useId, useState } from 'react'
import { Bike, PersonStanding, SlidersHorizontal, UsersRound } from 'lucide-react'

import { ACCIDENT_PLACES_META, TIME_SLOTS, type Participant, type PlaceFilters } from '@/lib/accidents/places'

const PARTICIPANTS: readonly { key: Participant; label: string; Icon: typeof Bike }[] = [
  { key: 'all', label: 'すべて', Icon: UsersRound },
  { key: 'pedestrian', label: '歩行者', Icon: PersonStanding },
  { key: 'bicycle', label: '自転車', Icon: Bike },
]
const chip = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border px-3 text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-strong'
const on = 'border-forest-strong bg-forest-strong font-bold text-white'
const off = 'border-border bg-card text-ink'

interface FilterBarProps {
  filters: PlaceFilters
  onChange: (patch: Partial<PlaceFilters>) => void
}

/** だれの事故か・いつの事故かで絞る。よく使うものだけを出し、残りは「くわしい条件」に入れる */
export function FilterBar({ filters, onChange }: FilterBarProps) {
  const slot = TIME_SLOTS.find(({ key }) => key === filters.time) ?? TIME_SLOTS[0]
  const schoolHours = filters.time === 'morning' || filters.time === 'afternoon'
  const extra = [filters.period !== 'all', filters.fatalOnly, filters.scope !== 'all'].filter(Boolean).length
  const [more, setMore] = useState(extra > 0)
  const panel = useId()
  return (
    <section aria-label="条件" className="space-y-2">
      <div role="group" aria-label="だれの事故" className="grid grid-cols-3 gap-1.5">
        {PARTICIPANTS.map(({ key, label, Icon }) => (
          <button key={key} type="button" aria-pressed={filters.participant === key} onClick={() => onChange({ participant: key })} className={`${chip} ${filters.participant === key ? on : off}`}>
            <Icon aria-hidden="true" className="size-5" />{label}
          </button>
        ))}
      </div>
      <div className="flex gap-1.5">
        <div role="group" aria-label="いつの事故" className="grid flex-1 grid-cols-5 gap-1.5">
          {TIME_SLOTS.map(({ key, label, hours }) => (
            <button key={key} type="button" aria-pressed={filters.time === key} aria-label={`${label}(${hours})`} onClick={() => onChange({ time: key })} className={`${chip} !px-0 ${filters.time === key ? on : off}`}>{key === 'morning' || key === 'afternoon' ? <span className="flex flex-col items-center leading-tight"><span>{key === 'morning' ? '登校' : '下校'}</span><span className="text-[11px]">時間帯</span></span> : label}</button>
          ))}
        </div>
        <button type="button" aria-expanded={more} aria-controls={panel} aria-label={`くわしい条件${extra > 0 ? `(${extra}つ使っています)` : ''}`} onClick={() => setMore((open) => !open)} className={`${chip} relative w-12 !px-0 ${more ? 'border-forest-strong bg-forest-soft text-forest-strong' : off}`}>
          <SlidersHorizontal aria-hidden="true" className="size-5" />
          {extra > 0 && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-safety-strong text-xs font-bold text-white">{extra}</span>}
        </button>
      </div>
      {filters.time !== 'all' && <p className="px-1 text-sm leading-6 text-ink-soft">{slot.label} = {slot.hours}{schoolHours && '（通学以外の事故も含みます）'}</p>}
      {more && (
        <div id={panel} role="group" aria-label="くわしい条件" className="flex flex-wrap gap-1.5">
          <button type="button" aria-pressed={filters.period === 'recent'} onClick={() => onChange({ period: filters.period === 'recent' ? 'all' : 'recent' })} className={`${chip} ${filters.period === 'recent' ? on : off}`}>最近3年({ACCIDENT_PLACES_META.recentFrom}〜{ACCIDENT_PLACES_META.lastYear}年)</button>
          <button type="button" aria-pressed={filters.fatalOnly} onClick={() => onChange({ fatalOnly: !filters.fatalOnly })} className={`${chip} ${filters.fatalOnly ? on : off}`}>死亡事故だけ</button>
          <button type="button" aria-pressed={filters.scope === 'intersection'} onClick={() => onChange({ scope: filters.scope === 'intersection' ? 'all' : 'intersection' })} className={`${chip} ${filters.scope === 'intersection' ? on : off}`}>交差点だけ</button>
          <button type="button" aria-pressed={filters.scope === 'road'} onClick={() => onChange({ scope: filters.scope === 'road' ? 'all' : 'road' })} className={`${chip} ${filters.scope === 'road' ? on : off}`}>交差点のほか</button>
        </div>
      )}
    </section>
  )
}
