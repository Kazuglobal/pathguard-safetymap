'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bike, CarFront, Check, ChevronLeft, ChevronRight, Copy, Footprints, Pause, Play, Printer, Share2, X } from 'lucide-react'
import { shareHash, type Cell, type Condition, type Walk } from '@/lib/accidents/family'
import type { Participant } from '@/lib/accidents/query'
import { PERIODS, inPeriod, positionLabel, total, type Period, type ReplayArea, type ReplayPoint } from '@/lib/accidents/replay'
import s from './family.module.css'

const source = 'https://www.npa.go.jp/publications/statistics/koutsuu/opendata/2025/opendata_2025.html'

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-label={title} className={s.modal}
    onCancel={e => { e.preventDefault(); close() }} onKeyDown={e => e.stopPropagation()}>
    <button className={s.close} aria-label="閉じる" onClick={close}><X size={20}/></button>
    {children}
  </dialog>
}

export interface Story { index: number; running: boolean }
export function Digest({ state, change, stop, area, counts, bicycle, end, kid }: {
  state: Story; change: (d: Story) => void; stop?: ReplayPoint; area: ReplayArea; counts: number[]
  bicycle: number; end: () => void; kid: boolean
}) {
  const { index, running } = state
  const part = PERIODS[index]
  const count = part && total(counts.filter((_, h) => inPeriod(h, part.id)))
  const name = kid ? ['いちにち', '学校にいくとき', 'かえるとき', 'ゆうがた'][index] : part?.name
  return <div className={s.story}>
    <div aria-live="polite">
      <small>30秒ガイド　{index + 1} / 6</small>
      <strong>{stop ? (stop.kind === 'road' ? '道路' : '交差点') + ' ・ ' + positionLabel(area, stop) :
        part ? name + '　' + count + '件' : 'おうちの人と道を確認しよう'}</strong>
      <span>{stop ? 'この地点で計' + total(stop.hours) + '件。周りをよく見よう。' :
        !index ? 'うち自転車が関わる事故は' + bicycle + '件' :
        part ? part.range + ' ・ ' + (count ? '点が大きいほど件数が多いよ' : '記録がない場所でも気をつけよう') :
        'みぎ、ひだり、もういちどみぎ'}</span>
    </div>
    <div className={s.row}>
      <button disabled={!index} aria-label="前の場面" onClick={() => change({ index: index - 1, running: false })}><ChevronLeft/></button>
      <button className={s.primary} aria-label={running ? 'ガイドを一時停止' : 'ガイドを再生'}
        onClick={() => change({ index, running: !running })}>{running ? <Pause/> : <Play/>}</button>
      <button aria-label="次の場面" onClick={() => index < 5 ? change({ index: index + 1, running: false }) : end()}><ChevronRight/></button>
      <button onClick={end}>終了</button>
    </div>
    {running && <i key={index} aria-hidden/>}
  </div>
}

export function Conditions({ value, cells, error, change, close, retry }: {
  value: Condition; cells: Cell[] | null; error: boolean; change: (v: Condition) => void; close: () => void; retry: () => void
}) {
  return <section className={s.weather}>
    <div className={s.row}>
      <button aria-pressed={value === 'rain'} onClick={() => change('rain')}>雨の日</button>
      <button aria-pressed={value === 'dusk'} onClick={() => change('dusk')}>日暮れ</button>
      <button onClick={close}>通常の地図へ</button>
    </div>
    {error ? <button onClick={retry}>読み込めませんでした。再試行</button> : <strong aria-live="polite">{cells ?
      '2025年 ・ ' + (value === 'rain' ? '雨天' : '日没の前後1時間') + '　' + total(cells.map(c => c.count)) + '件' : '集計中…'}</strong>}
    <p>中心が円内にある約250m四方の区画を集計。道路に対応しない記録も含み、通常表示とは集計対象が異なります。</p>
    <p><a href={source} target="_blank" rel="noreferrer">警察庁の2025年本票を加工</a> ・ 0件でも安全を意味しません。</p>
  </section>
}

export function Sharing({ area, period, participant, print }: {
  area: ReplayArea; period: Period; participant: Participant; print: () => void
}) {
  const [status, setStatus] = useState('')
  const url = location.origin + location.pathname + shareHash(area, period, participant)
  const link = useRef<HTMLInputElement>(null)
  return <>
    <h2>家族と確認する</h2>
    <p>リンクには検索の中心を約100m単位に丸めた位置、半径、時間帯と交通手段が入ります。位置がずれるため件数は変わることがあります。</p>
    <p><b>通学路の出発地と道順は含みません。</b>検索の中心が自宅の場合、近所が分かるので共有相手にご注意ください。</p>
    <input ref={link} className={s.url} aria-label="共有リンク" readOnly value={url} onFocus={e => e.target.select()}/>
    <div className={s.row}>
      {typeof navigator.share === 'function' && <button className={s.primary} onClick={async () => {
        try { await navigator.share({ title: '交通事故マップ', url }) }
        catch (err) { if ((err as Error).name !== 'AbortError') setStatus('リンクをコピーして共有してください。') }
      }}><Share2 size={16}/>共有する</button>}
      <button onClick={async () => {
        try { await navigator.clipboard.writeText(url); setStatus('コピーしました。LINEなどに貼り付けてください。') }
        catch { link.current?.select(); setStatus('選択したリンクをコピーしてください。') }
      }}><Copy size={16}/>リンクをコピー</button>
    </div>
    <p role="status">{status}</p>
    <h3>持ち歩くチェックシート</h3>
    <p>通常の地点集計と、確認したい場所を印刷します。通学路を開いているときは選択中の経路沿いを対象とし、自宅の位置は印刷しません。</p>
    <button className={s.primary} onClick={print}><Printer size={18}/>印刷・PDF保存</button>
  </>
}

export function Checklist({ place, area, stops, years, filter, walk }: {
  place: string; area: ReplayArea; stops: ReplayPoint[]; years?: number[]; filter: string; walk?: Walk
}) {
  const list = walk ? walk.stops.slice(0, 5).map(s => s.point) : stops
  return <article className={s.sheet}>
    <h1>おやこで歩く　通学路チェックシート</h1>
    <h2>{place.split('　')[0]}　{walk ? '通学路に沿って確認' : '半径' + area.radius + 'm　' + filter}</h2>
    <p>確認した日　　月　　日　　　いっしょに歩いた人　________________</p>
    <h3>道を歩いて、見つけたことを書こう</h3>
    {list.map((p, i) => <p key={p.id}>□　{1+i}. {p.kind === 'road' ? '道路' : '交差点'}　{positionLabel(area, p)}　{total(p.hours)}件　メモ ____________________</p>)}
    {!list.length && <p>表示できる地点がありません。実際の道をいっしょに確認しましょう。</p>}
    <h3>おうちの人と、できたらチェック</h3>
    {['わたる前に立ち止まった', 'みぎ、ひだりをよく見た', '車が止まったことをたしかめた', 'わたっている間もまわりを見た'].map(t => <p key={t}>□　{t}</p>)}
    <h3>あしたから気をつけたいこと</h3>
    <p>_________________________________________________________________</p>
    <p>警察庁 交通事故統計情報のオープンデータを加工 ・ 道路 © OpenStreetMap contributors</p>
    <small>{years && Math.min(...years)}〜{years && Math.max(...years)}年。地点を特定できた事故のみ。上の一覧は最大5地点。
      {walk && '学校から半径3kmの範囲で、経路から約50m以内の記録。'}記録の少なさは安全の保証ではありません。</small>
  </article>
}

export function Lesson({ bicycle }: { bicycle: boolean }) {
  const [bike, setBike] = useState(bicycle)
  const [take, replay] = useState(0)
  return <>
    <h2>みちの わたりかた</h2>
    <div className={s.row}>
      <button aria-pressed={!bike} onClick={() => setBike(false)}><CarFront/>まがる車</button>
      <button aria-pressed={bike} onClick={() => setBike(true)}><Bike/>じてんしゃ</button>
    </div>
    <svg key={take + String(bike)} className={s.lesson} role="img" aria-label="横断歩道の手前で止まり、左右と車両の停止を確認する例" viewBox="0 0 360 202">
      <rect width="360" height="202" fill="#d3eddd"/>
      <path d="M0 97H360M175 0V202" stroke="#fff" strokeWidth="99"/>
      <path d="M0 97H360M175 0V202" stroke="#566573" strokeWidth="88"/>
      <path d="M0 97H128M220 97H360M175 0V52M175 142V202" stroke="#faf4cd" strokeWidth="2" strokeDasharray="11 8"/>
      <path d="M260 56V139" stroke="white" strokeWidth="35" strokeDasharray="7 6"/>
      <path d={bike ? 'M32 74H230' : 'M153 190V118Q153 74 195 74H230'} stroke="#fbd66c" strokeWidth="3" fill="none" strokeDasharray="6 5"/>
      {bike ? <g className={s.bike}><circle r="16" fill="#e9fcfa"/><Bike x="-12" y="-12" color="#0d504a"/></g> :
        <g className={s.car}>
          <rect x="-21" y="-12" width="42" height="24" rx="7" fill="#ffac4b" stroke="white" strokeWidth="2"/>
          <path d="M-10-9H7L11-6V6L7 9H-10Z" fill="#213f59"/><path d="M-7-9H4V9H-7Z" fill="#ffca72"/>
        </g>}
      <g className={s.walker}><circle r="16" fill="#064b44"/><Footprints x="-10" y="-10" width="20" height="20" color="white"/></g>
      <g fill="#285849"><circle cx="32" cy="25" r="13"/><circle cx="61" cy="26" r="10"/><circle cx="314" cy="172" r="15"/></g>
      <text x="283" y="30" fontSize="13" fill="#163735" fontWeight="bold">とまる</text>
    </svg>
    <h3><Check/> いったん とまろう</h3>
    <p>みぎ、ひだり、もういちどみぎ。{bike ? 'じてんしゃ' : 'まがってくる車'}が とまったかな？　わたるときも、まわりを よくみよう。</p>
    <button onClick={() => replay(n => n + 1)}>もういちど見る</button>
    <p><small>一般的な注意例です。この場所で起きた事故の再現ではありません。<a href="https://www.npa.go.jp/bureau/traffic/0-1.pdf" target="_blank" rel="noreferrer">警察庁の資料</a></small></p>
  </>
}
