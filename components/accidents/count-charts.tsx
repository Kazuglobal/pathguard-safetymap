'use client'

import { useState } from 'react'

import { countText } from '@/lib/accidents/place-text'
import { TIME_SLOTS } from '@/lib/accidents/places'

/** 強調(朝・午後の時刻)と、そのほか。色だけでなく具体的な時刻を示す。 */
const EMPHASIS = '#D8660A'
const CONTEXT = '#B9AC92'
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)
const SCHOOL = TIME_SLOTS.filter(({ key }) => key === 'morning' || key === 'afternoon')
const isSchoolHour = (hour: number) => SCHOOL.some(({ includes }) => includes({ hour, dayOff: false }))
/** 目盛りの文字を、その時刻の棒のまん中に合わせる(1列 = 1時間) */
const TICKS = [
  { text: '0時', column: '1 / span 3', align: 'left' },
  { text: '7〜8時台', column: '7 / span 4', school: true },
  { text: '12時', column: '12 / span 3' },
  { text: '14〜16時台', column: '14 / span 5', school: true },
  { text: '23時', column: '21 / span 4', align: 'right' },
] as const

/** 件数がいちばん多い時間。少ない件数や、3つ以上並ぶときは、はっきり言えないので出さない */
function busiest(byHour: readonly number[]): string {
  const most = Math.max(...byHour)
  const hours = HOURS.filter((hour) => byHour[hour] === most)
  if (most < 3 || hours.length > 2) return ''
  return `いちばん多いのは ${hours.map((hour) => `${hour}時台`).join('と')} ${countText(most)}${hours.length > 1 ? 'ずつ' : ''}`
}

const height = (count: number, most: number) => (count === 0 ? '2px' : `${Math.max(8, (count / most) * 100)}%`)

/** 0〜23時台の件数。棒にふれると、その時間の件数を上に出す */
export function HourChart({ byHour, filtered = false }: { byHour: readonly number[]; filtered?: boolean }) {
  const [pointed, setPointed] = useState<number | null>(null)
  const most = Math.max(1, ...byHour)
  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span><span className="font-bold">時間ごとの件数</span><span className="ml-1 text-xs text-ink-soft">{filtered ? '選択条件に一致する事故' : '土日祝もふくむ'}</span></span>
        <span className="text-sm tabular-nums text-ink-soft" aria-hidden="true">{pointed === null ? busiest(byHour) : `${pointed}時台 ${countText(byHour[pointed])}`}</span>
      </figcaption>
      <div aria-hidden="true" onPointerLeave={() => setPointed(null)}>
        <div className="mt-2 flex h-20 items-stretch gap-[2px] border-b border-ink/30">
          {HOURS.map((at) => (
            <div key={at} className="flex flex-1 items-end" onPointerEnter={() => setPointed(at)} onPointerDown={() => setPointed(at)}>
              <div className="w-full rounded-t-[4px]" style={{ height: height(byHour[at], most), background: byHour[at] === 0 ? 'transparent' : isSchoolHour(at) ? EMPHASIS : CONTEXT, opacity: pointed === null || pointed === at ? 1 : 0.55 }} />
            </div>
          ))}
        </div>
        <div className="grid text-center text-xs text-ink-soft" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
          {TICKS.map(({ text, column, ...tick }) => (
            <span key={text} className={'school' in tick ? 'font-bold text-[#A8480A]' : undefined} style={{ gridColumn: column, gridRow: 1, textAlign: 'align' in tick ? tick.align : 'center' }}>{text}</span>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs leading-5 text-ink-soft">色付きの棒は朝7〜8時台・午後2〜4時台です。通学目的を示すものではありません。</p>
      <table className="sr-only">
        <caption>時間ごとの事故の件数</caption>
        <tbody>{HOURS.filter((at) => byHour[at] > 0).map((at) => <tr key={at}><th scope="row">{at}時台</th><td>{countText(byHour[at])}</td></tr>)}</tbody>
      </table>
    </figure>
  )
}

/** 年ごとの件数。7本だけなので、件数をすべて書く */
export function YearChart({ byYear }: { byYear: readonly { year: number; count: number }[] }) {
  const most = Math.max(1, ...byYear.map(({ count }) => count))
  return (
    <figure>
      <figcaption className="font-bold">年ごとの件数</figcaption>
      <ol className="mt-2 flex gap-1.5">
        {byYear.map(({ year, count }) => (
          <li key={year} className="flex flex-1 flex-col items-center text-xs tabular-nums">
            <span className="flex h-14 w-full flex-col items-center justify-end border-b border-ink/30">
              <span className={count === 0 ? 'text-ink-soft' : 'font-bold'}>{count}<span className="sr-only">件</span></span>
              <span aria-hidden="true" className="w-full max-w-7 rounded-t-[4px]" style={{ height: count === 0 ? 0 : `${Math.max(8, (count / most) * 68)}%`, background: CONTEXT }} />
            </span>
            <span className="mt-0.5 text-ink-soft"><span className="sr-only">{year}年</span><span aria-hidden="true">{`'${String(year).slice(2)}`}</span></span>
          </li>
        ))}
      </ol>
    </figure>
  )
}
