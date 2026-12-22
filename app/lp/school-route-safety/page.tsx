import Link from "next/link"
import { BRAND } from "@/lib/brand"
import { absoluteUrl, jsonLdString, publicPageMetadata } from "@/lib/seo"

const path = "/lp/school-route-safety"
const title = "通学路の危険箇所の見つけ方と安全マップの作り方"
const summary = "通学路の危険箇所を探すには、事故地図で過去の事故を調べ、親子で登下校の時間帯に道を歩きます。事故の記録がない場所でも、車が見えにくい角や歩道が途切れる地点を安全マップに書き込みましょう。"
const source = "https://www.mlit.go.jp/road/road/traffic/sesaku/pdf/leaflet_3.pdf"
const checks = [
  ["交差点や曲がり角", "塀や生け垣、駐車車両の陰で、子どもの目の高さから左右の車が見えにくくなる場所はありますか。"],
  ["歩道が途切れる道", "通学の列が広がったときや、自転車とすれ違うときに、車道にはみ出しそうな場所はありますか。"],
  ["抜け道や直線道路", "朝に近道として使う車や大型車が集中しませんか。見通しがよくても、車が速度を上げやすい道に注目します。"],
  ["駐車場や店舗の出入口", "歩道を横切る車が、どちらから来ますか。登校時と下校時で出入りの多さに違いはありますか。"],
  ["ヒヤリとした場所", "「急に自転車が来てびっくりしたのはどこ？」と聞いてみましょう。子どもが怖かった場面も点検の手がかりです。"],
] as const

export const metadata = publicPageMetadata(path, title, summary)

const schema = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  url: absoluteUrl(path),
  name: title,
  description: summary,
  inLanguage: "ja-JP",
  citation: source,
  isPartOf: { "@id": absoluteUrl("/#website") },
  breadcrumb: {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: BRAND.name, item: absoluteUrl("/lp") },
      { "@type": "ListItem", position: 2, name: title, item: absoluteUrl(path) },
    ],
  },
}

export default function SchoolRouteSafetyPage() {
  return (
    <main className="min-h-screen bg-[#fbf5e9] px-5 py-9 text-[#2b2723] sm:py-16 print:bg-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema) }} />
      <article className="mx-auto max-w-2xl leading-8 [&_h2]:mb-3 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:leading-snug [&_a]:underline [&_a]:underline-offset-4">
        <nav aria-label="パンくず" className="text-sm">
          <Link href="/lp">{BRAND.name}</Link> › 通学路の安全点検
        </nav>
        <h1 className="mb-5 mt-7 text-balance text-3xl font-bold leading-snug sm:text-4xl">{title}</h1>
        <p>{summary}</p>

        <h2>事故地図で何がわかる？</h2>
        <p>警察庁の交通事故オープンデータを使った地図で、都道府県と市区町村を選びます。徒歩通学なら歩行者、自転車通学なら自転車の事故に絞り、通学路に重なる交差点や道路を探してください。</p>
        <p className="my-4"><Link className="inline-block rounded-lg bg-[#ffca64] px-5 py-3 font-bold" href="/accidents">地域の交通事故を地図で調べる →</Link></p>
        <p>地図が示すのは過去の事故です。事故件数だけでは、今の通学路の安全性や、子ども一人あたりの事故の起きやすさは判断できません。</p>

        <h2>親子で歩くときの点検リスト</h2>
        <p>安全な場所で立ち止まり、行きと帰りで見え方を比べます。印刷したリストに、気になった場所と時間帯を書き込めます。</p>
        <ul className="mt-4 divide-y divide-stone-300 border-y border-stone-300">
          {checks.map(([label, question]) => (
            <li key={label} className="break-inside-avoid py-4">
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1.5 size-5 shrink-0 accent-emerald-800" />
                <span><strong className="block">{label}</strong>{question}</span>
              </label>
              <div className="hidden border-b border-dotted print:block">場所・時間帯</div>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm">チェックはこの画面での確認用です。サイトには保存されません。</p>

        <h2>通学路の安全マップはどう作る？</h2>
        <ol className="list-decimal space-y-2 pl-6">
          <li>学校から配られた地図などに、普段歩く道を線で引きます。</li>
          <li>気になった地点に番号を振り、「いつ・どこから・何が来るか」を余白に書きます。</li>
          <li>同じ番号の横に、親子で決めた行動を書きます。例えば「① 公園の角。朝は右の路地から自転車。角の手前で止まり、左右を見る」と記します。</li>
        </ol>
        <p className="mt-4">地域で共有する地図には、自宅の位置や子どもの名前、個別の通学時刻を載せず、点検してほしい地点だけを示しましょう。</p>

        <h2>危険な場所はどこに相談する？</h2>
        <p>通学路の点検をお願いしたいときは、学校の連絡窓口や自治体の教育委員会に相談できます。次のように場所と状況を具体的に伝えると、現地で確認しやすくなります。</p>
        <blockquote className="my-4 border-l-4 border-amber-500 bg-white p-5">〇〇公園の北東の角で、朝の登校時間帯に、塀の陰から出てきた自転車と児童がぶつかりそうになりました。添付の地図の①です。子どもの高さからの見通しを点検していただけますか。</blockquote>
        <p className="text-sm">点検の観点と相談先の参考資料　<a href={source}>国土交通省掲載「通学路の合同点検」関連資料（PDF）</a></p>
        <h2>地域の対策を調べる</h2>
        <ul className="space-y-2">
          <li><Link href="/safe-magazine/zone30plus-331-districts">通学路がゾーン30プラスの対象か調べる方法</Link></li>
          <li><Link href="/school-route-news">通学路の事故・防犯ニュースを地域別に見る</Link></li>
          <li><Link href="/lp">通学路の危険を地図で共有する無料アプリを見る</Link></li>
        </ul>
      </article>
    </main>
  )
}
