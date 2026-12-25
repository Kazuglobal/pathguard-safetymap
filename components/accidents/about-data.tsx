import { ACCIDENT_PLACES_META } from '@/lib/accidents/places'

const { firstYear, lastYear, radiusMeters, minimum, fewPlaces, accidents, highway, unknown, junctionNamesAt } = ACCIDENT_PLACES_META
const count = (value: number) => value.toLocaleString('ja-JP')
const link = 'underline underline-offset-4'

/** データの出どころ・数え方・気をつけて読むこと。検索から来た人にも見えるように、サーバーで書き出す */
export function AboutData() {
  return (
    <section aria-labelledby="about-data" className="mx-auto max-w-6xl px-4 pb-12 pt-8">
      <h2 id="about-data" className="text-xl font-bold">このデータについて</h2>
      <div className="mt-3 grid gap-x-10 gap-y-6 leading-7 md:grid-cols-2">
        <div>
          <h3 className="font-bold">もとのデータ</h3>
          <p>警察庁が公開している<a className={link} href="https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html" target="_blank" rel="noopener noreferrer">交通事故統計情報のオープンデータ</a>です。{firstYear}〜{lastYear}年に全国で起きた、けがや死亡のあった事故 {count(accidents)}件をもとにしています。車が傷ついただけの事故(物損事故)は入っていません。</p>
        </div>
        <div>
          <h3 className="font-bold">数え方</h3>
          <p>半径{radiusMeters}m以内で起きた事故を1つの場所にまとめ、{minimum}件以上あった場所を、件数の多い順に並べています。1件だけの場所を出すのは、そういう場所が{fewPlaces}か所に満たない町と、「死亡事故だけ」を選んだときです。1件の事故を2つの場所で数えることはありません。高速道路などの事故({count(highway)}件)と、位置の記録がない事故({count(unknown)}件)は、場所の件数に入れていません。「登校時間帯」「下校時間帯」は土日祝を除いた日の朝7〜8時台と午後2〜4時台です。学校の休校日や長期休暇、通行目的は判定していません。</p>
        </div>
        <div>
          <h3 className="font-bold">気をつけて読むこと</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>車や人が多く通る場所では、事故件数も多くなりやすいため、件数は事故にあう確率の順番ではありません。</li>
            <li>件数が少ない場所や、ここに出てこない場所が、安全とは限りません。</li>
            <li>もとのデータの年齢の区分は「0〜24歳」がいちばん下なので、子どもだけの件数は分かりません。学校周辺の集計も、指定された通学路や通学中の事故の集計ではありません。</li>
          </ul>
        </div>
        <div>
          <h3 className="font-bold">名前の出どころ</h3>
          <p>交差点と踏切の名前は <a className={link} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>(ODbL、{junctionNamesAt} 時点)、町の名前は<a className={link} href="https://www.e-stat.go.jp/gis" target="_blank" rel="noopener noreferrer">令和2年国勢調査の町丁・字等の境界(総務省統計局・e-Stat)</a>を加工して付けました。町の名前や道の形は、事故が起きたときから変わっていることがあります。</p>
        </div>
      </div>
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-4 leading-7">
          <h3 className="font-bold">事故件数と事故率の違い</h3>
          <p className="mt-1">件数は起きた事故の数。事故率は同じ場所・期間・時間帯の交通量で件数を割った指標です。たとえば、同じ期間に10万台が通った場所で10件、1万台が通った場所で5件起きたとすると、1万台あたりでは1件と5件になります（架空の例）。この地図では交通量の対応データがないため、事故率は未算出です。歩行者・自転車の事故率にはそれぞれに対応する交通量が必要です。</p>
          <p className="mt-2 text-sm"><a className={link} href="https://highways.dot.gov/safety/local-rural/improving-safety-rural-local-and-tribal-roads-safety-toolkit/step-2-conduct" target="_blank" rel="noopener noreferrer">参考：米国連邦道路局の事故件数と事故率の解説</a></p>
        </section>
        <section className="rounded-xl border border-border bg-card p-4 leading-7">
          <h3 className="font-bold">登下校時間帯と実際の通学中の事故の違い</h3>
          <p className="mt-1">この地図は発生時刻と曜日に基づく集計です。実際の登下校中の事故は、通行目的を確認できる別の統計で調べます。内閣府の令和7年交通安全白書は、小学生の歩行中の死者・重傷者数を通行目的別に集計しています（2020〜2024年、全国）。これはこの地図の地域別事故件数とは単位・対象・期間が異なります。</p>
          <dl aria-label="全国の参考統計：小学生の歩行中の死者・重傷者数（2020〜2024年）" className="mt-2 flex flex-wrap gap-2 text-sm">
            <div className="min-w-28 flex-1 rounded-lg bg-paper-deep px-3 py-2"><dt>実際の登校中</dt><dd className="font-bold tabular-nums">232人</dd></div>
            <div className="min-w-28 flex-1 rounded-lg bg-paper-deep px-3 py-2"><dt>実際の下校中</dt><dd className="font-bold tabular-nums">484人</dd></div>
          </dl>
          <p className="mt-1 text-xs leading-5 text-ink-soft">全国の死者・重傷者の人数（事故件数ではないため、地図の件数と合算しない）。</p>
          <p className="mt-2 text-sm"><a className={link} href="https://www8.cao.go.jp/koutu/taisaku/r07kou_haku/zenbun/genkyo/feature/feature_1_1.html" target="_blank" rel="noopener noreferrer">参考：内閣府 令和7年交通安全白書（特集・第4図）</a></p>
        </section>
      </div>
      <p className="mt-6 text-sm leading-6 text-ink-soft">出典: 警察庁「交通事故統計情報のオープンデータ」({firstYear}〜{lastYear}年)を加工して PathGuardian が作成。利用条件は<a className={link} href="https://www.npa.go.jp/rules/index.html" target="_blank" rel="noopener noreferrer">公共データ利用規約(第1.0版)</a>に従っています。</p>
    </section>
  )
}
