import Link from "next/link"
import { ACCIDENT_PREFECTURES } from "@/lib/accidents/prefectures"
import { schoolRouteSource } from "@/lib/accidents/school-route-sources"
import { TOWN_YEARS } from "@/lib/lp-town"
import { AreaPicker } from "./area-picker"

const regions = [
  ["北海道・東北", 1, 7],
  ["関東", 8, 14],
  ["中部", 15, 23],
  ["近畿", 24, 30],
  ["中国", 31, 35],
  ["四国", 36, 39],
  ["九州・沖縄", 40, 47],
] as const

export function LocalMaps() {
  return (
    <section id="local-maps" className="scroll-mt-5 print:hidden">
      <h2>地域から危険箇所を探す</h2>
      <p className="[@media(scripting:none)]:hidden">市区町村を選ぶと、平日の朝と午後の人身事故の件数と、事故が多い場所を調べられます。自宅の住所や子どもの名前の入力は不要です。</p>
      <noscript>下の地方名を開くと、都道府県の事故統計と、自治体や学校が公開している資料を選べます。</noscript>
      <AreaPicker />
      <p className="mt-3 text-sm leading-6">
        <Link href="/accidents">交通事故マップ</Link>と<Link href="/accidents/prefectures#weekday-towns" prefetch={false}>市区町村別の集計とCSV</Link>は警察庁の{TOWN_YEARS.first}〜{TOWN_YEARS.last}年の記録を使っています。平日の集計は土日祝、高速道路・自動車専用道、位置が分からない事故を除きます。通学以外の事故や大人の事故も含まれます。
      </p>
      <div id="school-sources" className="mt-7">
        <h3 className="text-lg font-bold">通学路マップと点検結果</h3>
        <p className="my-2 text-sm leading-6">47都道府県から1例ずつ紹介します。都道府県名から地域の事故統計を、資料名から自治体・学校の公式ページを開けます。</p>
        <div className="divide-y divide-ink-faint border-y border-ink-faint">
          {regions.map(([group, from, to]) => (
            <details key={group}>
              <summary className="cursor-pointer py-3 font-bold text-forest-strong">{group}</summary>
              <ul className="divide-y divide-ink-faint bg-paper-card px-3 text-sm leading-6">
                {ACCIDENT_PREFECTURES.slice(from - 1, to).map(({ code, name, path }) => {
                  const source = schoolRouteSource(code)
                  return (
                    <li key={code} className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-start gap-2">
                      <Link className="py-3" href={path} prefetch={false}>{name}</Link>
                      <a className="py-3" href={source.url}>{source.name}の{source.label}</a>
                    </li>
                  )
                })}
              </ul>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
