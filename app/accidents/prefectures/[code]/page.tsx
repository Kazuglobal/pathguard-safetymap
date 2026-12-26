import { cache } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { explorerPath } from '@/lib/accidents/explorer-url'
import { DEFAULT_FILTERS } from '@/lib/accidents/places'
import { ACCIDENT_PREFECTURES, ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { BRAND } from '@/lib/brand'
import { TOWN_YEARS, accidentMapUrl, countText, parsePrefectureHours, sum } from '@/lib/lp-town'
import { absoluteUrl, breadcrumbList, jsonLdString, publicPageMetadata } from '@/lib/seo'

type Props = { params: Promise<{ code: string }> }

// Workers の初回リクエストでは生成済みページがキャッシュにないことがある。
// 再生成を許可し、未対応のコードは reportFor で読み込み前に 404 にする。
export function generateStaticParams() {
  return ACCIDENT_PREFECTURES.map(({ code }) => ({ code }))
}

// 紹介ページのグラフと同じ集計をビルド時に読む。URL から任意のファイル名を受け取らない。
const reportFor = cache(async (code: string) => {
  const region = ACCIDENT_PREFECTURES.find(item => item.code === code)
  if (!region) notFound()
  const file = await import(`../../../../public/data/lp/town-hours/${region.code}.json`)
  const { walk, bike, towns } = parsePrefectureHours(code, file.default)
  // 市区町村を特定できない記録（沖縄県の 995・996 など）も県計には含まれる。
  const rows = towns.map(town => ({ ...town, walk: sum(town.walk), bike: sum(town.bike) }))
  const unknownWalk = sum(walk) - rows.reduce((total, town) => total + town.walk, 0)
  const unknownBike = sum(bike) - rows.reduce((total, town) => total + town.bike, 0)
  if (unknownWalk < 0 || unknownBike < 0) throw new Error('市区町村の合計が都道府県の事故件数を超えています')
  const { name, path } = region
  const title = `${name}の交通事故統計｜歩行者・自転車の時間帯別、市区町村別の件数`
  const description = `${TOWN_YEARS.first}〜${TOWN_YEARS.last}年の${TOWN_YEARS.count}年間に、${name}で歩行者が関わった人身事故は${countText(sum(walk))}、自転車が関わった人身事故は${countText(sum(bike))}です。`
  return { name, path, title, description, walk, bike, rows, unknownWalk, unknownBike }
})

export async function generateMetadata({ params }: Props) {
  const { path, title, description } = await reportFor((await params).code)
  return publicPageMetadata(path, title, description)
}

const link = 'font-bold text-forest-strong underline underline-offset-4'
const table = 'mt-4 w-full text-right text-sm tabular-nums [&_th]:py-2 [&_th:first-child]:text-left [&_td]:py-2 [&_tr]:border-b [&_tr]:border-ink/10'

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <td className="relative w-[37%]">
      <span aria-hidden="true" className={`absolute inset-y-1.5 right-0 rounded-sm ${color}`} style={{ width: `${value / max * 100}%` }} />
      <span className="relative pr-1.5">{value.toLocaleString('ja-JP')}</span>
    </td>
  )
}

export default async function PrefecturePage({ params }: Props) {
  const { code } = await params
  const { name, path, title, description, walk, bike, rows, unknownWalk, unknownBike } = await reportFor(code)
  const max = Math.max(1, ...walk, ...bike)
  const schema = {
    '@context': 'https://schema.org', '@type': 'WebPage', name: title, description,
    url: absoluteUrl(path), inLanguage: 'ja-JP', citation: ACCIDENT_SOURCE,
    isPartOf: { '@id': absoluteUrl('/#website') },
    breadcrumb: breadcrumbList([{ name: '交通事故マップ', path: '/accidents' }, { name, path }]),
  }

  return (
    <main className="min-h-screen bg-paper text-ink">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema) }} />
      <div className="mx-auto max-w-5xl px-4 py-7 leading-7 sm:px-8 sm:py-12">
        <nav aria-label="パンくず" className="flex flex-wrap gap-x-2 text-sm">
          <Link href="/lp" className={link}>{BRAND.name}</Link> › <Link href="/accidents" className={link}>交通事故マップ</Link> › {name}
        </nav>
        <h1 className="mt-7 text-2xl font-bold sm:text-4xl">{name}の交通事故統計</h1>
        <p className="mt-4 max-w-3xl text-lg font-bold leading-8">{description}</p>
        <p className="mt-2 max-w-3xl">警察庁の記録から、土日祝を含む全日・全年齢を集計しました。歩行者と自転車の事故は両方に含むため、件数は合算できません。</p>
        <div className="my-5 flex flex-wrap gap-3">
          <Link href={accidentMapUrl(code, '', 'walk')} className="rounded-xl bg-forest-strong px-5 py-3 font-bold text-white">歩行者の事故を地図で見る</Link>
          <Link href={accidentMapUrl(code, '', 'bike')} className="rounded-xl border border-forest-strong px-5 py-3 font-bold text-forest-strong">自転車の事故を地図で見る</Link>
        </div>
        <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="統計を選ぶ">
          <a className={link} href="#hourly">時間帯別</a>
          <a className={link} href="#municipalities">市区町村別</a>
          <Link href="/accidents#prefectures" className={link}>ほかの都道府県</Link>
        </nav>
        <section className="my-7 rounded-2xl bg-white p-5">
          <h2 className="text-lg font-bold">通学路を調べるときの注意点</h2>
          <p className="mt-2">この統計には通学以外の事故も含まれます。交通量や人口が違うため、件数だけで危険度を比べることはできません。地図の「登校」「下校」は土日祝を除いた時間帯に絞れます。</p>
          <Link href="/lp/school-route-safety" className={link}>親子で通学路の危険箇所を点検する方法</Link>
          <p className="mt-3 text-sm text-ink-soft">出典　警察庁「<a className={link} href={ACCIDENT_SOURCE}>交通事故統計情報のオープンデータ</a>」の本票（{TOWN_YEARS.first}〜{TOWN_YEARS.last}年）を{BRAND.name}が集計。物損のみの事故を除き、当事者AまたはBが歩行者・自転車の事故を数えています。</p>
        </section>
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <section id="hourly" className="scroll-mt-16">
            <h2 className="text-xl font-bold">時間帯別の人身事故件数</h2>
            <p className="mt-2 text-sm text-ink-soft">発生時刻で集計した{TOWN_YEARS.count}年間の合計です。棒の長さは左右共通の目盛りです。</p>
            <table className={table} aria-label={`${name}の時間帯別人身事故件数`}>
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
          <section id="municipalities" className="scroll-mt-16">
            <h2 className="text-xl font-bold">市区町村別の人身事故件数</h2>
            <p className="mt-2 text-sm text-ink-soft">地域名からその町の地図を開けます。地図では高速道路などの事故や、位置がわからない事故を除いています。</p>
            <table className={table} aria-label={`${name}の市区町村別人身事故件数`}>
              <thead><tr><th scope="col">市区町村</th><th scope="col">歩行者（件）</th><th scope="col">自転車（件）</th></tr></thead>
              <tbody>
                {rows.map(town => (
                  <tr key={town.code}>
                    <th scope="row">
                      <Link prefetch={false} className={`inline-block py-1 ${link}`} href={explorerPath({ area: { prefecture: code, municipality: town.code }, filters: DEFAULT_FILTERS, placeId: '' })}>
                        {town.name}
                      </Link>
                    </th>
                    <td>{town.walk.toLocaleString('ja-JP')}</td>
                    <td>{town.bike.toLocaleString('ja-JP')}</td>
                  </tr>
                ))}
                {(unknownWalk > 0 || unknownBike > 0) && (
                  <tr><th scope="row">市区町村不明</th><td>{unknownWalk}</td><td>{unknownBike}</td></tr>
                )}
              </tbody>
            </table>
          </section>
        </div>
        <p className="mt-8"><Link href="/accidents#prefectures" className={link}>都道府県別の交通事故統計に戻る</Link></p>
      </div>
    </main>
  )
}
