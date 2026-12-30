import { TOWN_YEARS, countText, type HourCounts, type TravelerCounts } from '@/lib/lp-town'

export const statisticsTable = 'mt-4 w-full text-right text-sm tabular-nums [&_th]:py-2 [&_th:first-child]:text-left [&_td]:py-2 [&_tr]:border-b [&_tr]:border-ink/10'

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <td className="relative w-[37%]">
      <span aria-hidden="true" className={`absolute inset-y-1.5 right-0 rounded-sm ${color}`} style={{ width: `${value / max * 100}%` }} />
      <span className="relative pr-1.5">{value.toLocaleString('ja-JP')}</span>
    </td>
  )
}

function peakHours(counts: HourCounts) {
  const peak = Math.max(...counts)
  const hours = counts.flatMap((count, hour) => count === peak ? [`${hour}時台`] : [])
  return `${hours.join('・')}（${countText(peak)}）`
}

export function HourlyTable({ name, walk, bike }: TravelerCounts & { name: string }) {
  const max = Math.max(1, ...walk, ...bike)
  return (
    <section id="hourly" className="scroll-mt-16">
      <h2 className="text-xl font-bold">時間帯別の人身事故件数</h2>
      <p className="mt-2 text-sm text-ink-soft">土日祝と高速道路などを含む全日、{TOWN_YEARS.count}年間の合計です。棒の長さは左右共通の目盛りです。</p>
      <p className="mt-2 text-sm">件数が最も多いのは、歩行者が{peakHours(walk)}、自転車が{peakHours(bike)}です。</p>
      <table className={statisticsTable} aria-label={`${name}の時間帯別人身事故件数`}>
        <thead><tr><th scope="col">時刻</th><th scope="col">歩行者（件）</th><th scope="col">自転車（件）</th></tr></thead>
        <tbody>
          {walk.map((count, hour) => (
            <tr key={hour}>
              <th scope="row">{hour}時台</th>
              <Bar value={count} max={max} color="bg-emerald-200" />
              <Bar value={bike[hour]} max={max} color="bg-amber-200" />
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
