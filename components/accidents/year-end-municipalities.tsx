'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUp, ArrowUpLeft, BarChart3, List, Map, X } from 'lucide-react'
import { ALL_PREFECTURES } from '@/lib/user-region'
import { baselineDays, firstYear, percent, periods, seasons, type Period } from '@/lib/accidents/year-end'
import { areasFor, areaStats, periodCount, type AreaStats } from '@/lib/accidents/year-end-municipalities'
import { orders, type MapView } from '@/lib/accidents/year-end-view'
import { averages, counts, DailyChart, limits } from './year-end-charts'
import { PeriodSwitch } from './year-end-controls'
import { displayChange, MunicipalityShapes, shade } from './municipality-shapes'
import common from './year-end-map.module.css'
import styles from './municipalities.module.css'

const number = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 2 })
const rate = (n: number) => n > 0 ? common.up : n < 0 ? common.down : undefined
const difference = ({ count, expected }: AreaStats) => count - expected
const signed = (n: number) => (n > 0 ? '+' : '') + number.format(n)
const prefCode = (index: number) => String(index + 1).padStart(2, '0')

function approximate(delta: number) {
  const size = Math.abs(delta)
  if (size < 1) return '1件未満'
  return (Number.isInteger(size) ? '' : '約') + counts.format(Math.round(size)) + '件'
}

function comparison(row: AreaStats) {
  if (row.change === null) return '通常期の記録が0件のため、増減率は計算できません。'
  if (row.sparse) return '通常期を同じ日数に換算すると5件未満です。少数の事故で割合が大きく変わるため、件数でご確認ください。'
  const diff = difference(row)
  if (diff === 0) return '通常期の同じ日数に換算した件数と一致します。'
  return '通常期より' + approximate(diff) + (diff > 0 ? '多くなりました。' : '少なくなりました。')
}

function splitComparison(row: AreaStats) {
  const december = areaStats(row.area, 'december')
  const january = areaStats(row.area, 'january')
  if (december.sparse || january.sparse) return null
  const describe = (part: AreaStats) => {
    const delta = difference(part)
    if (delta === 0) return '増減なし'
    return approximate(delta) + (delta > 0 ? '増' : '減')
  }
  return <p>年末は{describe(december)}、年始は{describe(january)}。</p>
}

function Summary({ row, period, reset }: { row: AreaStats, period: Period, reset: () => void }) {
  const { area, count, days, expected } = row
  return (
    <>
      <div className={styles.localTitle}>
        <h2>{area.name}</h2>
        {area.code.length > 2 && <button type="button" onClick={reset}><X size={14} />選択解除</button>}
      </div>
      <div role="status" aria-atomic="true">
        <span className={common.sr}>{area.name}、{periods[period].label}の人身事故</span>
        <div className={styles.headline}>
          <strong>{counts.format(count)}<small>件</small></strong>
          <span className={row.sparse ? undefined : rate(row.change)}>{displayChange(row)}</span>
        </div>
        <p>{periods[period].label}の人身事故（{seasons}回分・計{days}日間）</p>
        <p className={row.sparse ? styles.caution : styles.sentence}>{comparison(row)}</p>
        {period === 'both' && splitComparison(row)}
      </div>
      <div className={styles.figures}>
        <div>通常期の{days}日分<strong>{number.format(expected)} 件</strong></div>
        <div>通常期との差<strong className={rate(difference(row))}>{signed(difference(row))} 件</strong></div>
      </div>
      {row.sparse && row.change !== null && <details>
        <summary>参考値とした理由</summary>
        <p>事故が1件違うと増減率が約{number.format(100 / expected)}ポイント変わります。計算上の増減率は{percent(row.change)}です。</p>
      </details>}
      {!count && <p>この期間に人身事故の記録はありません。</p>}
    </>
  )
}

type Props = { view: MapView, update: (changes: Partial<MapView>) => void }

function Breakdown({ row, view, update }: Props & { row: AreaStats }) {
  const { area, days, count, expected } = row
  const { hours, period } = view
  return (
    <>
      <p>1日平均　通常期 {averages.format(expected / days)}件 → {periods[period].label} {averages.format(count / days)}件</p>
      {count > 0 && <DailyChart key={period + area.code} period={period} daily={area.daily} usualMean={expected / days} />}
      <div role="group" aria-label="詳しい内訳" className={styles.subtabs}>
        <button type="button" aria-pressed={!hours} onClick={() => update({ hours: false })}>年ごと</button>
        <button type="button" aria-pressed={hours} onClick={() => update({ hours: true })}>時間帯ごと</button>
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
    </>
  )
}

function ranking(order: MapView['order']) {
  return (a: AreaStats, b: AreaStats) => {
    if (order === 'count') return b.count - a.count
    if (order === 'code') return a.area.code.localeCompare(b.area.code)
    if (order === 'change') {
      if (a.sparse || b.sparse) return Number(a.sparse) - Number(b.sparse)
      return b.change - a.change
    }
    return difference(b) - difference(a)
  }
}

function jump(target: HTMLElement | null) {
  target?.focus({ preventScroll: true })
  target?.scrollIntoView?.({ block: 'start' })
}

export default function MunicipalityExplorer({ view, update }: Props) {
  const { code, period, separate, order, byCount } = view
  const pref = code.slice(0, 2)
  const { parts, total, hasWards } = areasFor(pref, separate)
  const rows = parts.map(area => areaStats(area, period))
  const current = rows.find(row => row.area.code === code) ?? areaStats(total, period)
  const ranked = [...rows].sort(ranking(order))
  const threshold = byCount ? [1, 5, 10, 30, 100] : limits
  const summary = useRef<HTMLDivElement>(null)
  const map = useRef<HTMLElement>(null)
  const details = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const [previousRow, setPreviousRow] = useState<{ button: HTMLButtonElement, y: number, code: string } | null>(null)
  const showResult = useRef(false)
  const stayOnMap = useRef(false)
  const goBack = () => {
    const saved = previousRow
    if (!saved?.button.isConnected) return jump(list.current)
    saved.button.focus({ preventScroll: true })
    window.scrollBy(0, saved.button.getBoundingClientRect().top - saved.y)
  }

  useEffect(() => {
    if (stayOnMap.current) {
      stayOnMap.current = false
      return
    }
    const el = summary.current
    if (!el) return
    const position = el.getBoundingClientRect()
    if (showResult.current || position.top < 0 || position.bottom > window.innerHeight) jump(el)
    showResult.current = false
  }, [code])

  function choose(next: string) {
    setPreviousRow(null)
    update({ code: next, separate: next.startsWith(pref) && separate })
  }
  const periodCountLabel = (p: Period) => counts.format(areaStats(current.area, p).count) + '件'

  return (
    <div className={styles.explorer}>
      <div className={styles.filters}>
        <select aria-label="都道府県" value={pref} onChange={e => choose(e.target.value)}>
          {ALL_PREFECTURES.map((name, i) => <option key={name} value={prefCode(i)}>{name}</option>)}
        </select>
        <select aria-label="市区町村" value={current.area.code} onChange={e => choose(e.target.value)}>
          <option value={pref}>すべての市区町村</option>
          {parts.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
        </select>
        {hasWards && <label><input type="checkbox" checked={separate} onChange={() => {
          setPreviousRow(null)
          update({ separate: !separate, code: pref })
        }} />政令市を区別に表示</label>}
      </div>
      <div className={styles.layout}>
        <aside className={styles.info} aria-label="選んだ地域の詳細">
          <div className={styles.result} ref={summary} tabIndex={-1}>
            <PeriodSwitch period={period} select={period => update({ period })}
              title={current.area.name + 'の人身事故（過去' + seasons + '回の合計）'}
              values={{ both: periodCountLabel('both'), december: periodCountLabel('december'), january: periodCountLabel('january') }} />
            <Summary row={current} period={period} reset={() => choose(pref)} />
            <div className={styles.shortcuts}>
              <button type="button" onClick={() => jump(map.current)}><Map size={16} aria-hidden />地図</button>
              <button type="button" onClick={() => jump(details.current)}><BarChart3 size={16} aria-hidden />内訳</button>
              <button type="button" onClick={() => jump(list.current)}><List size={16} aria-hidden />地域比較</button>
            </div>
            {previousRow?.code === code && <button type="button" className={styles.back} onClick={goBack}>
              <ArrowUpLeft size={16} aria-hidden />一覧の続きに戻る
            </button>}
          </div>
          <div className={styles.details} ref={details} tabIndex={-1}>
            <h3>{current.area.name}の内訳　{periods[period].label}</h3>
            <Breakdown row={current} view={view} update={update} />
            <button type="button" className={styles.back} onClick={() => jump(summary.current)}><ArrowUp size={16} aria-hidden />地域・期間の選択に戻る</button>
          </div>
        </aside>
        <section className={styles.panel} aria-label="市区町村別の地図" ref={map} tabIndex={-1}>
          <div className={styles.mapHead}>
            <h2>{total.name}<span>{rows.length}市区町村</span></h2>
            <div role="group" aria-label="地図の色分け" className={styles.subtabs}>
              <button type="button" aria-pressed={!byCount} onClick={() => update({ byCount: false })}>増減率</button>
              <button type="button" aria-pressed={byCount} onClick={() => update({ byCount: true })}>事故件数</button>
            </div>
          </div>
          <p className={styles.explain}>{periods[period].label}（{current.days}日分）の{byCount ? '合計件数　濃い紫ほど多い' : '通常期比　青は減少、オレンジは増加'}</p>
          <div className={styles.key}>
            <div>{Array.from({ length: 6 }, (_, i) => <i key={i} className={byCount ? styles['level' + i] : common['tone' + i]} />)}</div>
            <div>{threshold.map(n => <span key={n}>{!byCount && n > 0 ? '+' : ''}{n}{byCount ? '件' : '%'}</span>)}</div>
          </div>
          {!byCount && <div className={styles.exceptions}>
            <span><i className={styles.unchanged} />増減なし</span>
            <span><i className={styles.sparse} />少数</span>
            <span><i className={styles.neutral} />比較不可</span>
          </div>}
          <MunicipalityShapes key={pref + separate} rows={rows} selected={current.area.code} byCount={byCount} onSelect={next => {
            stayOnMap.current = next !== code
            choose(next)
          }} />
          <button type="button" className={styles.back} onClick={() => jump(summary.current)}>
            <ArrowUp size={16} aria-hidden />{current.area.name}の集計を見る
          </button>
          <p className={styles.explain}>交通量や天候は未調整です。移動1回あたりの危険度は示しません。</p>
        </section>
      </div>

      <section className={styles.list} ref={list} tabIndex={-1}>
        <div className={styles.listHead}>
          <h2>{total.name}の市区町村別比較</h2>
          <select aria-label="一覧の並び順" value={order} onChange={e => {
            setPreviousRow(null)
            update({ order: e.target.value as MapView['order'] })
          }}>
            {Object.entries(orders).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <p>{periods[period].label}の実際の件数と、通常期の1日平均を{current.days}日分に換算した件数を比較。通常期換算が5件未満の地域は増加率順の末尾に表示します。</p>
        <table data-order={order}>
          <thead><tr><th>市区町村</th><th>通常期換算（件）</th><th>{periods[period].label}（件）</th><th>差（件）</th><th>増減率</th></tr></thead>
          <tbody>{ranked.map(row => (
            <tr key={row.area.code} data-selected={row === current}>
              <th><button type="button" onClick={event => {
                const button = event.currentTarget
                setPreviousRow({ button, y: button.getBoundingClientRect().top, code: row.area.code })
                if (row === current) return jump(summary.current)
                showResult.current = true
                update({ code: row.area.code })
              }}><i className={shade(row, byCount)} /><span>{row.area.name}
                <small>実際 {counts.format(row.count)}件 ／ 通常期換算 {number.format(row.expected)}件</small>
              </span></button></th>
              <td>{number.format(row.expected)}</td>
              <td>{counts.format(row.count)}</td>
              <td className={rate(difference(row))}>{signed(difference(row))}</td>
              <td className={row.sparse ? undefined : rate(row.change)}>{displayChange(row)}</td>
            </tr>
          ))}</tbody>
        </table>
      </section>
    </div>
  )
}
