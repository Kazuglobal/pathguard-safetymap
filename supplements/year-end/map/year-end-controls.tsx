import { useId, useRef, useState } from 'react'
import { Check, Link2, Search } from 'lucide-react'
import { searchPlaces } from './year-end-view'
import { periods, type Period } from './year-end'
import styles from './year-end-map.module.css'

type SearchResult = ReturnType<typeof searchPlaces>[number]

export function Lookup({ choose }: { choose: (place: SearchResult) => void }) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(-1)
  const show = open && !!query.trim()
  const hits = show ? searchPlaces(query) : []
  const select = (place: SearchResult) => {
    setQuery('')
    setOpen(false)
    setIndex(-1)
    input.current?.blur()
    choose(place)
  }

  return (
    <div className={styles.lookup}>
      <label className={styles.sr} htmlFor={id}>市区町村を探す</label>
      <div>
        <Search size={19} aria-hidden />
        <input id={id} ref={input} type="search" autoComplete="off" role="combobox"
          aria-expanded={show} aria-autocomplete="list" aria-controls={id + '-list'}
          aria-activedescendant={show && hits[index] ? id + '-' + index : undefined}
          placeholder="市区町村を検索（漢字・かな）" value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true); setIndex(-1) }}
          onFocus={() => setOpen(true)}
          onBlur={() => { setOpen(false); setIndex(-1) }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return
            if (e.key === 'Escape') {
              e.preventDefault()
              setOpen(false)
              setIndex(-1)
            }
            if (e.key === 'Enter' && show) {
              const result = hits[index] ?? (hits.length === 1 ? hits[0] : undefined)
              if (result) select(result)
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setOpen(true)
              if (!hits.length) return
              const next = e.key === 'ArrowDown' ? (index + 1) % hits.length : index <= 0 ? hits.length - 1 : index - 1
              setIndex(next)
              document.getElementById(id + '-' + next)?.scrollIntoView?.({ block: 'nearest' })
            }
          }} />
        <span className={styles.sr} role="status">{show ? '候補 ' + hits.length + '件' : ''}</span>
        <div className={styles.results} hidden={!show}>
          <div id={id + '-list'} role="listbox" aria-label="市区町村の候補">
            {hits.map((p, i) => (
              <div key={p.code} id={id + '-' + i} role="option" aria-selected={i === index}
                onMouseDown={e => e.preventDefault()} onClick={() => select(p)}>
                <span>{p.prefecture}</span>{p.name}
              </div>
            ))}
          </div>
          {!hits.length && <p>該当する市区町村がありません。駅名や番地を外すか、ひらがなで入力してください。</p>}
        </div>
      </div>
    </div>
  )
}

export function ShareView({ hash }: { hash: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')
  const [url, setUrl] = useState('')
  async function copy() {
    // Always share the published map, even when the page was opened through a test host.
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    const link = (canonical?.href ?? location.origin + location.pathname) + hash
    setUrl(link)
    try {
      await navigator.clipboard.writeText(link)
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }
  return (
    <div className={styles.share}>
      <button type="button" onClick={copy} aria-label="この条件のリンクをコピー">
        {status === 'copied' ? <Check size={16} /> : <Link2 size={16} />}
        <span role="status">{status === 'copied' ? 'コピー済み' : 'リンクをコピー'}</span>
      </button>
      {status === 'manual' && <div>
        <label>このリンクを選択してコピーしてください
          <input type="text" readOnly value={url} onFocus={e => e.target.select()} />
        </label>
        <button type="button" onClick={() => setStatus('idle')}>閉じる</button>
      </div>}
    </div>
  )
}

interface SwitchProps {
  period: Period
  select: (period: Period) => void
  title: string
  values: Record<Period, string>
}

export function PeriodSwitch({ period, select, title, values }: SwitchProps) {
  return (
    <div className={styles.period}>
      <p>{title}</p>
      <div role="group" aria-label="比較する期間" className={styles.switcher}>
        {(Object.keys(periods) as Period[]).map(key => (
          <button key={key} type="button" aria-pressed={period === key} onClick={() => select(key)}>
            {periods[key].label}<span>{periods[key].dates}</span>
            <strong>{values[key]}</strong>
          </button>
        ))}
      </div>
    </div>
  )
}
