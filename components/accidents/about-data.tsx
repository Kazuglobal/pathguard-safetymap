import Link from 'next/link'

import { ACCIDENT_PLACES_META } from '@/lib/accidents/places'
import { ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { ACCIDENT_MAP_UPDATED } from '@/lib/seo'

const { firstYear, lastYear, radiusMeters, minimum, fewPlaces, accidents, highway, unknown, junctionNamesAt } = ACCIDENT_PLACES_META
const count = (value: number) => value.toLocaleString('ja-JP')
const link = 'underline underline-offset-4'

/** データの出どころ・数え方・気をつけて読むこと。検索から来た人にも見えるように、サーバーで書き出す */
export function AboutData() {
  return (
    <section aria-labelledby="about-data" className="mx-auto max-w-6xl px-4 pb-12 pt-8">
      <h2 id="about-data" className="text-xl font-bold">交通事故マップの見方</h2>
      <div className="mt-3 grid gap-x-10 gap-y-6 leading-7 md:grid-cols-2">
        <div>
          <h3 className="font-bold">何年の、どんな事故が載っていますか？</h3>
          <p>警察庁が公開している<a className={link} href={ACCIDENT_SOURCE} target="_blank" rel="noopener noreferrer">交通事故統計情報のオープンデータ</a>です。{firstYear}〜{lastYear}年に全国で起きた、けがや死亡のあった事故 {count(accidents)}件をもとにしています。車が傷ついただけの事故(物損事故)は入っていません。</p>
        </div>
        <div>
          <h3 className="font-bold">地図の印は事故の正確な位置ですか？</h3>
          <p>印は周辺の事故をまとめた代表地点です。道路のどちら側で起きたか、どの方向から車が来たかまでは特定できません。</p>
          <p>半径{radiusMeters}m以内で起きた事故を1つの場所にまとめ、{minimum}件以上あった場所を、件数の多い順に並べています。1件だけの場所を出すのは、そういう場所が{fewPlaces}か所に満たない町と、「死亡事故だけ」を選んだときです。1件の事故を2つの場所で数えることはありません。高速道路などの事故({count(highway)}件)と、位置の記録がない事故({count(unknown)}件)は、場所の件数に入れていません。「登校」「下校」は、土日祝をのぞいた日の件数です。</p>
        </div>
        <div>
          <h3 className="font-bold">今日の事故や渋滞もわかりますか？</h3>
          <p>事故や交通規制の速報には対応していません。過去の記録から、通る道を調べるときにお使いください。</p>
        </div>
        <div>
          <h3 className="font-bold">登下校の時間帯で調べるには？</h3>
          <p>「登校」は平日7〜8時台、「下校」は平日14〜16時台です。「歩行者」「自転車」と組み合わせて絞り込めます。<Link href="/accidents/prefectures#weekday" className={link}>平日の時間別集計とCSV</Link>には、1件だけの場所の事故も含めています。</p>
        </div>
        <div>
          <h3 className="font-bold">事故が少ない場所なら安心ですか？</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>車や人がたくさん通る場所ほど、件数は多くなります。事故にあう確率の順番ではありません。</li>
            <li>件数が少ない場所や、ここに出てこない場所が、安全とは限りません。</li>
            <li>もとのデータの年齢の区分は「0〜24歳」がいちばん下なので、子どもだけの件数は分かりません。</li>
          </ul>
        </div>
        <div>
          <h3 className="font-bold">交差点や町の名前の出典は？</h3>
          <p>交差点と踏切の名前は <a className={link} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>(ODbL、{junctionNamesAt} 時点)、町の名前は<a className={link} href="https://www.e-stat.go.jp/gis" target="_blank" rel="noopener noreferrer">令和2年国勢調査の町丁・字等の境界(総務省統計局・e-Stat)</a>を加工して付けました。町の名前や道の形は、事故が起きたときから変わっていることがあります。</p>
        </div>
      </div>
      <p className="mt-6 text-sm leading-6 text-ink-soft">出典: 警察庁「交通事故統計情報のオープンデータ」({firstYear}〜{lastYear}年)を加工して PathGuardian が作成。利用条件は<a className={link} href="https://www.npa.go.jp/rules/index.html" target="_blank" rel="noopener noreferrer">公共データ利用規約(第1.0版)</a>に従っています。</p>
      <p className="mt-2 text-sm text-ink-soft">ページ更新日　<time dateTime={ACCIDENT_MAP_UPDATED}>{ACCIDENT_MAP_UPDATED.replaceAll('-', '/')}</time></p>
    </section>
  )
}
