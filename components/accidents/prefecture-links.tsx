import Link from 'next/link'

import { ACCIDENT_PREFECTURES } from '@/lib/accidents/prefectures'
import { NATIONAL_HOURS, TOWN_YEARS, countText, sum } from '@/lib/lp-town'

export function PrefectureLinks() {
  return (
    <nav id="prefectures" aria-labelledby="prefectures-title" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-8">
      <h2 id="prefectures-title" className="text-xl font-bold">都道府県別の交通事故統計</h2>
      <p className="mt-2 max-w-3xl leading-7">
        {TOWN_YEARS.first}〜{TOWN_YEARS.last}年に全国で起きた人身事故のうち、歩行者が関わった事故は{countText(sum(NATIONAL_HOURS.walk))}、自転車が関わった事故は{countText(sum(NATIONAL_HOURS.bike))}です。全年齢が対象で、両方が関わる事故はそれぞれに含みます。
      </p>
      <p className="mt-2 text-sm text-ink-soft">都道府県を選ぶと、交差点周辺の地図と市区町村別の事故件数を確認できます。通学路の点検資料も同じ地域から探せます。</p>
      <ul className="mt-4 grid grid-cols-4 gap-1.5 sm:grid-cols-6 lg:grid-cols-10">
        {ACCIDENT_PREFECTURES.map(({ code, name, path }) => (
          <li key={code}>
            <Link href={path} prefetch={false} className="flex min-h-11 items-center justify-center rounded-lg border border-forest/20 bg-white text-sm font-bold text-forest-strong hover:underline">
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
