'use client'

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { ChevronDown, LoaderCircle, LocateFixed, MapPin, School, Search } from 'lucide-react'

import { searchAreas, type AreaIndex, type AreaSelection } from '@/lib/accidents/areas'
import { looksLikeSchoolName, searchSchools, type SchoolSearchResult } from '@/lib/school-search'

const field = 'min-h-12 w-full rounded-xl border border-border bg-card px-3 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-strong'
const option = 'flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-forest-soft focus-visible:bg-forest-soft focus-visible:outline-none'

interface AreaPickerProps {
  index: AreaIndex | null
  area: AreaSelection
  /** いま見ている範囲の名前(「水戸市」「水戸市立◯◯小学校のまわり」) */
  title: string
  /** 町やまわりを選んだあとか(まだなら、選ぶように案内する) */
  chosen: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onChooseArea: (area: AreaSelection) => void
  onChooseSchool: (school: SchoolSearchResult) => void
  onLocate: () => void
  locating: boolean
  locationError: string | null
}

type SchoolSearch = { status: 'idle' } | { status: 'searching' } | { status: 'failed' } | { status: 'done'; schools: readonly SchoolSearchResult[] }

/** 「どの町を見るか」。町の名前・学校の名前・現在地・都道府県のどれからでも選べる */
export function AreaPicker({ index, area, title, chosen, open, onOpenChange, onChooseArea, onChooseSchool, onLocate, locating, locationError }: AreaPickerProps) {
  const id = useId()
  const [text, setText] = useState('')
  const [schools, setSchools] = useState<SchoolSearch>({ status: 'idle' })
  const request = useRef<AbortController | null>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const query = text.trim()
  const options = useMemo(() => (index ? searchAreas(index, query, 6) : []), [index, query])
  const towns = useMemo(() => {
    if (!index || !area.prefecture) return []
    const inPrefecture = ({ code }: { code: string }) => code.startsWith(area.prefecture)
    return [...index.cities.filter(inPrefecture).map(({ code, name }) => ({ code, name: `${name}ぜんたい` })), ...index.towns.filter(inPrefecture)].sort((a, b) => a.code.localeCompare(b.code))
  }, [index, area.prefecture])

  useEffect(() => () => request.current?.abort(), [])

  const change = (value: string) => {
    request.current?.abort()
    setText(value)
    setSchools({ status: 'idle' })
  }
  const finish = () => {
    change('')
    onOpenChange(false)
    // 押したボタンは消えるので、キーボードや読み上げの人が迷わないように、町の名前のボタンへ移す
    opener.current?.focus({ preventScroll: true })
  }
  const chooseArea = (selection: AreaSelection) => { finish(); onChooseArea(selection) }

  // 打つたびに外の検索サービスへ送らず、ボタンを押したときだけ送る
  const findSchools = async () => {
    if (!query) return
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setSchools({ status: 'searching' })
    try {
      const found = await searchSchools(query, { signal: controller.signal })
      // 同じ学校が2つの登録で返ることがある
      setSchools({ status: 'done', schools: found.filter((school, at) => found.findIndex(({ name, address }) => name === school.name && address === school.address) === at) })
    } catch {
      if (!controller.signal.aborted) setSchools({ status: 'failed' })
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (options.length > 0 && !looksLikeSchoolName(query)) chooseArea(options[0].selection)
    else void findSchools()
  }

  return (
    <section aria-label="調べる町" className="rounded-2xl border border-border bg-card shadow-tanken-soft">
      <div className="flex items-stretch">
        <button ref={opener} type="button" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => onOpenChange(!open)} className="flex min-h-14 min-w-0 flex-1 items-center gap-2 rounded-l-2xl px-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-strong">
          <MapPin aria-hidden="true" className="size-5 shrink-0 text-forest-strong" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-ink-soft">{chosen ? '見ている場所' : '町を選んでください'}</span>
            <span className="block truncate text-lg font-bold leading-tight">{title}</span>
          </span>
          <ChevronDown aria-hidden="true" className={`size-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <button type="button" onClick={onLocate} disabled={locating} className="flex shrink-0 items-center gap-1.5 rounded-r-2xl border-l border-border px-3 font-bold text-forest-strong hover:bg-forest-soft disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-forest-strong">
          {locating ? <LoaderCircle aria-hidden="true" className="size-5 animate-spin" /> : <LocateFixed aria-hidden="true" className="size-5" />}
          現在地
        </button>
      </div>
      {locationError && <p role="alert" className="border-t border-border px-4 py-3 text-sm leading-6">{locationError}</p>}

      {open && (
        <div id={`${id}-panel`} className="space-y-4 border-t border-border p-3">
          <form role="search" onSubmit={submit}>
            <label htmlFor={`${id}-search`} className="mb-1 block text-sm font-bold">町の名前・学校の名前でさがす</label>
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-ink-soft" />
              <input id={`${id}-search`} type="search" value={text} onChange={(event) => change(event.target.value)} autoComplete="off" enterKeyHint="search" placeholder="例: 水戸、みと、◯◯小学校" className={`${field} pl-10`} />
            </div>
            {query && (
              <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border">
                {options.map(({ selection, name, prefectureName }) => (
                  <li key={selection.municipality || selection.prefecture}>
                    <button type="button" className={option} onClick={() => chooseArea(selection)}>
                      <MapPin aria-hidden="true" className="size-4 shrink-0 text-forest-strong" />
                      <span className="font-bold">{name}</span>
                      <span className="text-sm text-ink-soft">{prefectureName}</span>
                    </button>
                  </li>
                ))}
                <li>
                  <button type="button" className={option} onClick={() => void findSchools()} disabled={schools.status === 'searching'}>
                    <School aria-hidden="true" className="size-4 shrink-0 text-safety-strong" />
                    <span>「{query}」という<b>学校</b>をさがす</span>
                  </button>
                </li>
              </ul>
            )}
            <div aria-live="polite">
              {schools.status === 'searching' && <p className="px-1 pt-2 text-sm">学校をさがしています…</p>}
              {schools.status === 'failed' && <p className="px-1 pt-2 text-sm">学校をさがせませんでした。時間をおいて、もう一度お試しください。</p>}
              {schools.status === 'done' && schools.schools.length === 0 && <p className="px-1 pt-2 text-sm">「{query}」という学校は見つかりませんでした。町の名前もつけてみてください(例: 水戸市 ◯◯小学校)。</p>}
            </div>
            {schools.status === 'done' && schools.schools.length > 0 && (
              <ul aria-label="見つかった学校" className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border">
                {schools.schools.map((school) => (
                  <li key={school.id}>
                    <button type="button" className={option} onClick={() => { finish(); onChooseSchool(school) }}>
                      <School aria-hidden="true" className="size-4 shrink-0 text-safety-strong" />
                      <span className="min-w-0"><span className="block font-bold">{school.name}</span><span className="block truncate text-sm text-ink-soft">{school.address}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm font-bold">都道府県
              <select value={area.prefecture} disabled={!index} onChange={(event) => onChooseArea({ prefecture: event.target.value, municipality: '' })} className={`${field} mt-1 font-normal`}>
                <option value="">全国</option>
                {index?.prefectures.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
            <label className="text-sm font-bold">市区町村
              <select value={area.municipality} disabled={towns.length === 0} onChange={(event) => chooseArea({ prefecture: area.prefecture, municipality: event.target.value })} className={`${field} mt-1 font-normal disabled:opacity-60`}>
                <option value="">{area.prefecture ? '県ぜんたい' : '先に都道府県'}</option>
                {towns.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
          </div>
        </div>
      )}
    </section>
  )
}
