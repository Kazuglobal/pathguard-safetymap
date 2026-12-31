import Link from "next/link"
import { FileText, MapPinned } from "lucide-react"
import { BRAND } from "@/lib/brand"
import { INSPECTION_REPORTS } from "@/lib/accidents/school-route-inspections"
import { SCHOOL_ROUTE_SOURCES } from "@/lib/accidents/school-route-sources"
import {
  SCHOOL_ROUTE_GUIDE_UPDATED,
  SCHOOL_ROUTE_WORKSHEET_PATH,
  absoluteUrl,
  breadcrumbList,
  jsonLdString,
  primaryImageOfPage,
  publicPageMetadata,
} from "@/lib/seo"
import { InspectionStatus, inspectionDataset } from "./inspection-status"
import { MapExample } from "./map-example"
import { LocalMaps } from "./local-maps"
import { PrintSheet } from "./print-sheet"
import styles from "./guide.module.css"

const path = "/lp/school-route-safety"
const titleParts = ["通学路の危険箇所マップの", "探し方と作り方"]
const title = titleParts.join("")
const summary = `通学路の危険箇所は、自治体や学校の点検マップと、登下校の時間帯の交通事故マップで調べられます。47都道府県の公開資料${SCHOOL_ROUTE_SOURCES.length}件と市区町村別の事故件数を地域から探せます。親子で地図を作れる点検シートと記入例をPDFで配布しています。`
const sources = {
  inspection: "https://www.mlit.go.jp/road/road/traffic/sesaku/pdf/leaflet_3.pdf",
  police: "https://www.npa.go.jp/bureau/traffic/0-1.pdf",
  handbook: "https://anzenkyouiku.mext.go.jp/todoufuken/data/08ibaraki/08-10.pdf#page=12",
}
const checks = [
  ["交差点や曲がり角", "塀や生け垣、駐車車両の陰で、子どもの高さから車が見えにくくなる場所はありますか。"],
  ["歩道が途切れる道", "友達と並んだり、自転車とすれ違ったりするとき、車道にはみ出しそうですか。"],
  ["抜け道や直線道路", "朝に近道として使う車が集中しませんか。見通しのよい道でも車の速さに注目します。"],
  ["駐車場や店の出入口", "歩道を横切る車はどちらから来ますか。行きと帰りで出入りの多さは違いますか。"],
  ["ヒヤリとした場所", "「急に自転車が来てびっくりしたのはどこ？」と子どもに聞いてみましょう。"],
] as const

export const metadata = publicPageMetadata(path, title, summary)

const schema = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  url: absoluteUrl(path),
  name: title,
  description: summary,
  inLanguage: "ja-JP",
  citation: [...SCHOOL_ROUTE_SOURCES.map(row => row.url), ...INSPECTION_REPORTS, ...Object.values(sources)],
  hasPart: inspectionDataset,
  dateModified: SCHOOL_ROUTE_GUIDE_UPDATED,
  primaryImageOfPage: primaryImageOfPage(path),
  isPartOf: { "@id": absoluteUrl("/#website") },
  breadcrumb: breadcrumbList([{ name: title, path }]),
}

export default function SchoolRouteSafetyPage() {
  return (
    <div className={styles.guide}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema) }} />
      <article className="mx-auto max-w-2xl leading-8 print:max-w-none">
        <header className="print:hidden">
          <nav aria-label="パンくず" className="flex flex-wrap items-center gap-2 text-sm">
            <Link href="/lp" prefetch={false}>{BRAND.name}</Link> <span aria-hidden="true">›</span> 通学路の安全点検
          </nav>
          <h1 className="mb-4 mt-7 font-bold leading-snug">
            {titleParts.map(part => <span key={part} className="inline-block">{part}</span>)}
          </h1>
          <p>{summary}</p>
          <div className="mb-3 mt-5 flex flex-col gap-3 sm:flex-row">
            <a href="#local-maps" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-forest-strong px-4 py-2 font-bold text-white">
              <MapPinned aria-hidden="true" size={20} />
              地域からマップを探す
            </a>
            <PrintSheet />
          </div>
          <noscript><p>ブラウザーの印刷メニューから点検シートを印刷できます。</p></noscript>
          <a href={SCHOOL_ROUTE_WORKSHEET_PATH} type="application/pdf" className="inline-flex min-h-11 items-center gap-2 text-forest-strong">
            <FileText aria-hidden="true" size={18} className="shrink-0" />
            A4の点検シートと記入例（PDF）
          </a>
          <p className="text-sm leading-6">1ページ目に地図を描く方眼、3か所の記入欄、5つの点検項目をまとめました。2ページ目は架空の町の記入例です。</p>
          <nav aria-label="点検ガイドの目次" className="mt-3 flex flex-wrap gap-x-5 text-sm font-bold leading-10">
            <a href="#district">学区の地図を探す</a>
            <a href="#example">記入例を見る</a>
            <a href="#checklist">親子で点検する</a>
            <a href="#inspection-status">全国の対策状況</a>
          </nav>
        </header>

        <LocalMaps />
        <section id="district" className="scroll-mt-5 print:hidden">
          <h2>自分の学区の地図はどこにある？</h2>
          <dl className="space-y-4">
            <div>
              <dt className="font-bold">学校が指定した通学路</dt>
              <dd>学校の配布資料を確認します。手元にない場合や工事で道が変わった場合は、学校に最新の経路を確認してください。</dd>
            </div>
            <div>
              <dt className="font-bold">地域で点検した危険箇所</dt>
              <dd>市区町村のサイトで「通学路合同点検」「対策箇所図」を探し、学校名と点検年度を確認します。地図の番号を対策一覧と照らし合わせると、指摘された理由や対策の進み具合を確認できます。</dd>
            </div>
            <div>
              <dt className="font-bold">過去に事故が起きた場所</dt>
              <dd>警察庁のデータを使った<Link prefetch={false} href="/accidents">交通事故マップ</Link>で市区町村を選び、「歩行者」や「自転車」、「登校」や「下校」で絞り込みます。<Link prefetch={false} href="/accidents/prefectures">都道府県別の交通事故統計</Link>では時間帯ごとの件数も確認できます。</dd>
            </div>
          </dl>
          <p className="mt-4 border-l-4 border-sun pl-4">事故が記録されていない道にも、見通しの悪い角があります。事故件数だけで通学路の安全性を判断せず、親子で実際に確かめましょう。</p>
        </section>

        <section id="example" className="scroll-mt-5 print:hidden">
          <h2>通学路の安全マップの作り方と記入例</h2>
          <ol className="list-decimal space-y-2 pl-6">
            <li>学校の地図や点検シートに、目印と普段歩く道を描きます。</li>
            <li>気になった場所に番号を振り、いつ、どこから、何が来るかを書きます。</li>
            <li>その場所でどうするか、子どもが自分で言える短い言葉で書き添えます。</li>
          </ol>
          <MapExample />
          <p>共有する地図には、自宅の位置、子どもの名前、個別の通学時刻を載せず、点検してほしい場所だけを示しましょう。</p>
        </section>

        <div className={styles.paperTitle}>
          <strong>わが家の通学路の安全マップ</strong>
          <span>点検日　　　年　　　月　　　日</span>
        </div>
        <section id="checklist" className={styles.checks}>
          <h2>親子で歩くときの点検リスト</h2>
          <p>安全な場所で立ち止まり、行きと帰りで見え方を比べます。確認した項目にチェックを入れましょう。</p>
          <ul className="mt-4 divide-y divide-ink-faint border-y border-ink-faint">
            {checks.map(([label, question]) => (
              <li key={label}>
                <label className="flex cursor-pointer items-start gap-3 py-4">
                  <input type="checkbox" className="mt-1.5 size-5 shrink-0 accent-forest-strong" />
                  <span><strong className="block">{label}</strong>{question}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm print:hidden">チェックはこの画面での確認用です。サイトには保存されません。</p>
          <div className="mt-4 print:hidden"><PrintSheet /></div>
        </section>
        <PaperMap />

        <section className="print:hidden">
          <h2>危険な場所はどこに相談する？</h2>
          <p>学校の連絡窓口や自治体の教育委員会に、地図上の番号と、その場所で起きたことを伝えます。</p>
          <blockquote className="my-4 border-l-4 border-sun bg-paper-card p-5">地図の①、公園の角で、朝の登校中に塀の陰から出てきた自転車と児童がぶつかりそうになりました。子どもの高さからの見通しを点検していただけますか。</blockquote>

          <h2>地域の対策を調べる</h2>
          <ul className="space-y-2">
            <li><Link href="/safe-magazine/zone30plus-331-districts" prefetch={false}>通学路がゾーン30プラスの対象か調べる方法</Link></li>
            <li><Link href="/school-route-news" prefetch={false}>通学路の事故・防犯ニュースを地域別に見る</Link></li>
            <li><Link href="/lp" prefetch={false}>通学路の危険を地図で共有する無料アプリを見る</Link></li>
          </ul>
        </section>

        <InspectionStatus />
        <footer className="mt-10 border-t border-ink-faint pt-5 text-sm leading-6 print:hidden">
          <h2 className="font-bold">参考資料</h2>
          <ul className="my-3 space-y-2">
            <li><a href={sources.inspection}>国土交通省「通学路における交通安全の更なる確保について」（PDF）</a></li>
            <li><a href={sources.police}>警察庁「こどもの交通事故防止対策の要点」（PDF）</a></li>
            <li><a href={sources.handbook}>文部科学省掲載「通学安全リーダーハンドブック」安全マップづくり（PDF）</a></li>
          </ul>
          <p>{BRAND.name}　<time dateTime={SCHOOL_ROUTE_GUIDE_UPDATED}>{SCHOOL_ROUTE_GUIDE_UPDATED.replaceAll("-", "/")}</time> 更新</p>
        </footer>
      </article>
    </div>
  )
}

// 紙にだけ出す記入欄。背景印刷をオフにしても方眼を残す。
function PaperMap() {
  return (
    <div id="paper-map" className={styles.paperMap}>
      <h2>目印と通学路を描き、気になった場所に番号をつけよう</h2>
      <svg aria-hidden="true" width="100%" height="100%">
        <defs>
          <pattern id="route-grid" width="8mm" height="8mm" patternUnits="userSpaceOnUse">
            <path d="M0 31V0H31" fill="none" stroke="currentColor" strokeWidth="0.6" opacity="0.45" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#route-grid)" />
      </svg>
      <table>
        <caption>地図と同じ番号に、そこで気づいたことを書こう</caption>
        <thead>
          <tr><th scope="col">番号</th><th scope="col">場所・時間帯</th><th scope="col">何がどこから来る？</th><th scope="col">親子で決めた行動</th></tr>
        </thead>
        <tbody>
          {[1, 2, 3].map(number => (
            <tr key={number}><th scope="row">{number}</th><td /><td /><td /></tr>
          ))}
        </tbody>
      </table>
      <p>共有するときは、自宅の位置、子どもの名前、個別の通学時刻を書かないでください。</p>
      <p>{BRAND.name}　{BRAND.siteUrl}{path}</p>
    </div>
  )
}
