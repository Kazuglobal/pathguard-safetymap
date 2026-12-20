'use client'

import { useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { ALL_PREFECTURES } from '@/lib/user-region'
import { baselineDays, firstYear, percent, periods, seasons, type Period } from '@/lib/accidents/year-end'
import {
  areaStats, areasFor, locations, periodCount, prefectureName, type AreaStats,
} from '@/lib/accidents/year-end-municipalities'
import { averages, counts, DailyChart, limits } from './year-end-charts'
import { displayChange, MunicipalityShapes, shade } from './municipality-shapes'
import common from './year-end-map.module.css'
import styles from './municipalities.module.css'

const number = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 2 })
const rate = (n: number) => n > 0 ? common.up : n < 0 ? common.down : undefined
const difference = ({ count, expected }: AreaStats) => count - expected
const prefCode = (index: number) => String(index + 1).padStart(2, '0')

function Lookup({ onSelect }: { onSelect: (code: string) => void }) {
  const [query, setQuery] = useState('')
  const term = query.replace(/[\s　]/g, '')
  const matches = term && locations.filter(p => (prefectureName(p.code) + p.name).includes(term))
  const select = (code: string) => {
    setQuery('')
    onSelect(code)
  }
  return (
    <div className={styles.lookup} onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) setQuery('')
    }} onKeyDown={e => { if (e.key === 'Escape') setQuery('') }}>
      <Search size={18} aria-hidden />
      <input type="search" aria-label="全国の市区町村名を検索" placeholder="全国から検索（例：八戸市）"
        value={query} onChange={e => setQuery(e.target.value)}
        onKeyDown={e => {
          if (!e.nativeEvent.isComposing && e.key === 'Enter' && matches && matches.length === 1) select(matches[0].code)
        }} />
      {matches && <div className={styles.results}>
        {!matches.length && <p>該当する地域がありません</p>}
        {matches.map(p => <button key={p.code} type="button" onMouseDown={e => e.preventDefault()} onClick={() => select(p.code)}>
          <span>{prefectureName(p.code)}</span>{p.name}
        </button>)}
      </div>}
    </div>
  )
}

function LocalDetail({ row, period, reset }: { row: AreaStats, period: Period, reset: () => void }) {
  const [hours, setHours] = useState(false)
  const { area, change, count, days, baseline, expected } = row
  return (
    <aside className={styles.info} aria-label="選んだ地域の詳細">
      <div className={styles.localTitle}>
        <h2 aria-live="polite">{area.name}</h2>
        {area.code.length > 2 && <button type="button" onClick={reset}><X size={14} />選択解除</button>}
      </div>
      <div className={styles.headline}>
        <strong>{counts.format(count)}<small>件</small></strong>
        <span className={row.sparse ? undefined : rate(change)}>{displayChange(row)}</span>
      </div>
      <p>{periods[period].label}の合計（{days}日間）</p>
      <div className={styles.figures}>
        <div>通常期の{days}日分<strong>{number.format(expected)} 件</strong></div>
        <div>通常期との差<strong className={rate(difference(row))}>{difference(row) > 0 ? '+' : ''}{number.format(difference(row))} 件</strong></div>
      </div>
      {row.sparse && <p className={styles.caution}>{change === null
        ? '通常期の記録が0件のため、増減率は計算できません。'
        : `通常期の${days}日分が5件未満です。増減率（${percent(change)}）は参考値です。`}</p>}
      <p>1日平均　通常期 {averages.format(baseline / baselineDays)}件 → {periods[period].label} {averages.format(count / days)}件</p>
      {count > 0 ? <DailyChart key={period + area.code} period={period} daily={area.daily} usualMean={baseline / baselineDays} />
        : <p className={styles.empty}>対象期間の人身事故の記録はありません。</p>}
      <div role="group" aria-label="詳しい内訳" className={styles.subtabs}>
        <button type="button" aria-pressed={!hours} onClick={() => setHours(false)}>年ごと</button>
        <button type="button" aria-pressed={hours} onClick={() => setHours(true)}>時間帯ごと</button>
      </div>
      <table className={styles.breakdown}>
        <thead><tr><th>{hours ? '時間帯' : '年末〜年始'}</th><th>通常期換算</th><th>{periods[period].label}</th></tr></thead>
        <tbody>{(hours ? area.hours : area.winters).map((v, i) => {
          const annual = firstYear + i
          const usual = v[0] * days / baselineDays
          const observed = periodCount(v, period)
          return <tr key={i}>
            <th>{hours ? `${i * 6}〜${i * 6 + 5}時台` : `${annual}〜${String(annual + 1).slice(-2)}年`}</th>
            <td>{number.format(usual)}件</td><td className={rate(observed - usual)}>{observed}件</td>
          </tr>
        })}</tbody>
      </table>
      <p>通常期は{hours ? `各時間帯を${days}日分` : `各回を${days / seasons}日分`}に換算しています。</p>
    </aside>
  )
}

interface Props {
  place: string
  period: Period
  onSelect: (code: string) => void
}

export default function MunicipalityExplorer({ place, onSelect, period }: Props) {
  const [byCount, setByCount] = useState(false)
  const [wardPref, setWardPref] = useState('')
  const [order, setOrder] = useState('difference')
  const top = useRef<HTMLDivElement>(null)
  const pref = place.slice(0, 2)
  const selected = locations.find(row => row.code === place)
  const separate = !!selected?.city || wardPref === pref
  const { parts, total, hasWards } = areasFor(pref, separate)
  const rows = parts.map(area => areaStats(area, period))
  const current = rows.find(row => row.area.code === place) ?? areaStats(total, period)
  const ranked = [...rows].sort((a, b) => {
    if (order === 'count') return b.count - a.count
    if (order === 'code') return a.area.code.localeCompare(b.area.code)
    if (order === 'change') {
      if (a.sparse || b.sparse) return Number(a.sparse) - Number(b.sparse)
      return b.change - a.change
    }
    return difference(b) - difference(a)
  })
  function choose(code: string) {
    const area = locations.find(p => p.code === code)
    setWardPref(area?.city ? code.slice(0, 2) : '')
    onSelect(code)
  }
  const threshold = byCount ? [1, 5, 10, 30, 100] : limits
  return (
    <div ref={top} className={styles.explorer}>
      <div className={styles.filters}>
        <select aria-label="都道府県" value={pref} onChange={e => choose(e.target.value)}>
          {ALL_PREFECTURES.map((name, i) => <option key={name} value={prefCode(i)}>{name}</option>)}
        </select>
        <select aria-label="市区町村" value={current.area.code} onChange={e => onSelect(e.target.value)}>
          <option value={pref}>すべての市区町村</option>
          {parts.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
        </select>
        <Lookup onSelect={choose} />
        {hasWards && <label><input type="checkbox" checked={separate} onChange={() => {
          setWardPref(separate ? '' : pref)
          onSelect(pref)
        }} />政令市を区別に表示</label>}
      </div>
      <div className={styles.layout}>
        <section className={styles.panel} aria-label="市区町村別の地図">
          <div className={styles.mapHead}>
            <h2>{total.name}<span>{parts.length}市区町村</span></h2>
            <div role="group" aria-label="地図の色分け" className={styles.subtabs}>
              <button type="button" aria-pressed={!byCount} onClick={() => setByCount(false)}>増減率</button>
              <button type="button" aria-pressed={byCount} onClick={() => setByCount(true)}>事故件数</button>
            </div>
          </div>
          <div className={styles.key}>
            <div>{Array.from({ length: 6 }, (_, i) => <i key={i} className={byCount ? styles['level' + i] : common['tone' + i]} />)}</div>
            <div>{threshold.map(n => <span key={n}>{!byCount && n > 0 && '+'}{n}{byCount ? '件' : '%'}</span>)}</div>
          </div>
          <p className={styles.explain}>{byCount ? `${periods[period].label}の合計（${current.days}日間）。濃い色ほど件数が多い地域です。` :
            '青は減少、オレンジは増加。灰色は少数・比較不可・増減なし。'}</p>
          <MunicipalityShapes key={pref + separate} rows={rows} selected={current.area.code} byCount={byCount} onSelect={onSelect} />
        </section>
        <LocalDetail row={current} period={period} reset={() => onSelect(pref)} />
      </div>

      <section className={styles.list}>
        <div className={styles.listHead}>
          <h2>{total.name}の市区町村別比較</h2>
          <select aria-label="一覧の並び順" value={order} onChange={e => setOrder(e.target.value)}>
            <option value="difference">増加件数が多い順</option>
            <option value="change">増加率が高い順</option>
            <option value="count">事故件数が多い順</option>
            <option value="code">自治体コード順</option>
          </select>
        </div>
        <p>通常期の1日平均を{current.days}日分に換算して比較しています。換算後5件未満の地域は増減率順の末尾に表示します。</p>
        <table>
          <thead><tr><th>市区町村</th><th>通常期換算</th><th>{periods[period].label}</th><th>差</th><th>増減率</th></tr></thead>
          <tbody>{ranked.map(row => (
            <tr key={row.area.code} data-selected={row === current}>
              <th><button type="button" onClick={() => {
                onSelect(row.area.code)
                top.current?.scrollIntoView({ block: 'start' })
              }}><i className={shade(row, byCount)} />{row.area.name}</button></th>
              <td>{number.format(row.expected)}</td>
              <td>{counts.format(row.count)}</td>
              <td className={rate(difference(row))}>{difference(row) > 0 ? '+' : ''}{number.format(difference(row))}</td>
              <td className={row.sparse ? undefined : rate(row.change)}>{displayChange(row)}</td>
            </tr>
          ))}</tbody>
        </table>
      </section>
    </div>
  )
}
