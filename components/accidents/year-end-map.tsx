'use client'

import { lazy, Suspense, useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, Map, MapPin, Snowflake } from 'lucide-react'
import {
  baselineDays, comparePeriod, firstYear, lastYear, percent, periods, seasons, type Period,
} from '@/lib/accidents/year-end'
import styles from './year-end-map.module.css'
import { averages, counts, DailyChart, limits, tone } from './year-end-charts'

const MunicipalityExplorer = lazy(() => import('./year-end-municipalities'))

function WinterScene() {
  return (
    <svg className={styles.scene} viewBox="0 0 250 122" aria-hidden="true">
      <circle cx="161" cy="44" r="31" fill="#ffb36d" />
      <path fill="#a5cdd2" d="M0 103 49 50Q54 44 60 50L81 66 119 19Q123 14 128 19L187 82 218 62 250 103Z" />
      <path fill="#fff" d="m38 62 11-12q5-6 11 0l15 12-15-3-6 7-7-6zm54-9 27-34q4-5 9 0l31 33-22-6-9 13-12-16-11 9-4-6Z" />
      <path fill="#70adb1" d="M0 102Q40 66 96 82T180 78Q217 63 250 99V105H0Z" />
      <path fill="#fff" d="M0 100Q57 85 115 99T250 99V112H0Z" />
      <g fill="#245655">
        {[22, 49, 197, 223].map((x, i) => (
          <path key={x} transform={`translate(${x} 103) scale(${[0.74, 1, 0.8, 1.1][i]})`}
            d="M-2 0v-9h-14l9-14h-6l9-13h-5L0-54l9 18H4l9 13H7l9 14H2V0Z" />
        ))}
      </g>
      <g stroke="#173f44" strokeWidth="3" strokeLinejoin="round">
        <path d="M82 103V85l12-3 13-17h42l15 20 10 3v15Z" fill="#ed6643" />
        <path d="M105 82l6-12h33l9 12Z" fill="#eaf8f6" />
        <path d="M126 70v12M106 64v-6h36v6" fill="none" />
        <rect x="110" y="51" width="28" height="10" rx="3" fill="#ffbe5c" />
        <circle cx="101" cy="103" r="8" fill="#234b50" />
        <circle cx="156" cy="103" r="8" fill="#234b50" />
      </g>
      <path d="M101 103h.1m55 0h.1M170 94h1" stroke="#fff" strokeLinecap="round" strokeWidth="5" />
      <path d="M19 112H231" stroke="#7ca9ab" strokeWidth="2" strokeLinecap="round" />
      <g fill="none" stroke="#6799a3" strokeWidth="2" strokeLinecap="round">
        <path d="M50 14v15m-6-11 12 7m-12 0 12-7M205 26v16m-7-12 14 8m-14 0 14-8M80 37v8m-4-4h8" />
      </g>
    </svg>
  )
}

export function YearEndMap() {
  const [period, setPeriod] = useState<Period>('both')
  const [code, setCode] = useState('00')
  const [place, setPlace] = useState('')
  useEffect(() => {
    function readLocation() {
      const match = /^#municipalities(?:\/(\d{2}(?:\d{3})?))?(?:\/(both|december|january))?$/.exec(location.hash)
      if (!match) return setPlace('')
      const prefix = Number(match[1]?.slice(0, 2))
      const initial = prefix >= 1 && prefix <= 47 ? match[1] : '02'
      setCode(initial.slice(0, 2))
      setPlace(initial)
      setPeriod((match[2] as Period) || 'both')
    }
    readLocation()
    window.addEventListener('hashchange', readLocation)
    return () => window.removeEventListener('hashchange', readLocation)
  }, [])

  function navigate(nextPlace: string, nextPeriod = period) {
    setPlace(nextPlace)
    setPeriod(nextPeriod)
    if (nextPlace) setCode(nextPlace.slice(0, 2))
    const hash = nextPlace ? `#municipalities/${nextPlace}/${nextPeriod}` : ''
    window.history.replaceState(window.history.state, '', location.pathname + location.search + hash)
  }
  const { regions, national, increasing, days } = comparePeriod(period)
  const current = regions.find(row => row.code === code) ?? national
  const { label } = periods[period]
  const weeks = baselineDays / seasons / 2 / 7
  return (
    <main className={styles.page}>
      <div className={styles.heading}>
        <div>
          <p className={styles.kicker}><Snowflake size={17} aria-hidden /> 交通事故データマップ　{firstYear}年12月〜{lastYear}年1月</p>
          <h1>年末年始、<wbr />事故が増えるのはどこ？</h1>
          <p>{seasons}回分の年末年始と通常期（前後各{weeks}週間）で、人身事故の1日平均を比較</p>
        </div>
        <div role="group" aria-label="比較する期間" className={styles.switcher}>
          {(Object.keys(periods) as Period[]).map(key => (
            <button key={key} type="button" aria-pressed={period === key} onClick={() => navigate(place, key)}>
              {periods[key].label}<span>{periods[key].dates}</span>
            </button>
          ))}
        </div>
      </div>

      <nav className={styles.modes} aria-label="地図の範囲">
        <button type="button" aria-pressed={!place} onClick={() => navigate('')}>都道府県</button>
        <button type="button" aria-pressed={!!place} onClick={() => {
          if (!place) navigate(code === '00' ? '02' : code)
        }}><Map size={18} aria-hidden />市区町村</button>
        {!place && code !== '00' && (
          <button type="button" onClick={() => navigate(code)}>{current.name}の詳細へ<ChevronRight size={16} aria-hidden /></button>
        )}
      </nav>
      {place ? (
        <Suspense fallback={<p role="status">市区町村の地図を読み込み中…</p>}>
          <MunicipalityExplorer period={period} place={place} onSelect={navigate} />
        </Suspense>
      ) : <div className={styles.content}>
        <section className={styles.map} aria-label="都道府県別の増減率">
          <div className={styles.summary}>
            <div>
              <h2>通常期より事故が増えた地域</h2>
              <p aria-live="polite"><strong>{increasing.length}</strong> / 47 都道府県</p>
            </div>
            <WinterScene />
          </div>
          <div className={styles.legend}>
            <div><span>減少</span>通常期比<span>増加</span></div>
            <div aria-hidden="true">
              {Array.from({ length: limits.length + 1 }, (_, i) => <i key={i} className={styles['tone' + i]} />)}
            </div>
            <div>{limits.map(v => <span key={v}>{v > 0 ? '+' : ''}{v}%</span>)}</div>
          </div>
          <div className={styles.tiles} role="group" aria-label="都道府県を選択">
            {regions.map(row => (
              <button key={row.code} type="button" className={tone(row.change)}
                data-pref={row.code} style={{ gridArea: 'p' + row.code }}
                aria-label={`${row.name} ${percent(row.change)}`} aria-pressed={row.code === code}
                onClick={() => setCode(row.code === code ? '00' : row.code)}>
                {row.code === '01' ? row.name : row.name.slice(0, -1)}
                <span>{percent(row.change)}</span>
              </button>
            ))}
          </div>
          <p className={styles.hint} aria-live="polite">
            <MapPin size={16} aria-hidden />
            {code === '00' ? '地図で地域を選ぶと詳細を表示' :
              `${current.name}　${averages.format(current.dailyMean)}件/日（${percent(current.change)}）`}
          </p>
        </section>

        <aside className={styles.detail} aria-label="地域の詳細">
          <div className={styles.selection}>
            <div>
              <select value={code} onChange={event => setCode(event.target.value)} aria-label="地域を選択">
                {[national, ...regions].map(row => <option key={row.code} value={row.code}>{row.name}</option>)}
              </select>
              <ChevronDown size={18} aria-hidden />
            </div>
            <strong aria-live="polite" className={current.change > 0 ? styles.up : styles.down}>
              {percent(current.change)}
            </strong>
          </div>
          <div className={styles.means}>
            <div>通常期<strong>{averages.format(current.usualMean)}<small> 件/日</small></strong></div>
            <ChevronRight size={22} aria-hidden />
            <div>{label}<strong>{averages.format(current.dailyMean)}<small> 件/日</small></strong></div>
          </div>
          <p className={styles.total}>{label}の合計　{counts.format(current.count)}件（{days}日間）</p>
          {code !== '00' && (
            <button className={styles.drill} type="button" onClick={() => navigate(code)}>
              {current.name}の市区町村を見る<ChevronRight size={16} aria-hidden />
            </button>
          )}
          <DailyChart key={period + code} period={period} daily={current.daily} usualMean={current.usualMean} />

          <section className={styles.ranking}>
            <h2>{increasing.length > 5 ? '増加率の上位5地域' : '事故が増えた地域'}</h2>
            {increasing.slice(0, 5).map((row, index) => (
              <button key={row.code} type="button" onClick={() => setCode(row.code)}
                aria-pressed={current.code === row.code}>
                <span>{index + 1}</span>{row.name}<strong className={styles.up}>{percent(row.change)}</strong>
                <ChevronRight size={16} aria-hidden />
              </button>
            ))}
          </section>
        </aside>
      </div>}

      <footer className={styles.notes}>
        <p>出典　<a href="https://www.npa.go.jp/publications/statistics/koutsuu/opendata/index_opendata.html">警察庁「交通事故統計情報のオープンデータ」</a>（本票、{firstYear}〜{lastYear}年）を加工して作成</p>
        {place && <p>地図　<a href="https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2025.html">国土交通省「国土数値情報（行政区域データ）」</a>（2025年1月1日）を簡略化して作成。一部の小島を省略しています。</p>}
        <details>
          <summary>集計方法と注意点</summary>
          {place && <>
            <p>東京23区は区ごとに集計し、政令指定都市は市と区を切り替えられます。<a href="https://www.city.hamamatsu.shizuoka.jp/kikaku/kuseido/">区の再編</a>があった浜松市は全期間を市単位で集計しました。北方地域の6村は対象外です。</p>
            <p>市区町村は本票のコードを使用しました。沖縄県の旧コード995・996の219件のみ、事故の座標と簡略化前の行政区域を照合して集計しました。境界付近では実際の所管と異なる場合があります。</p>
            <p>通常期の1日平均に対象日数を掛けた件数が5件未満の場合、少数の事故で増減率が大きく変わるため、増減率の地図では灰色にしています。この基準は統計的な有意差を示すものではありません。</p>
          </>}
          <p>{firstYear}年12月〜{firstYear + 1}年1月から{lastYear - 1}年12月〜{lastYear}年1月までの{seasons}回を、事故が発生した日と都道府県で集計しました。死傷者が出た事故を1件ずつ数え、物損のみの事故は含めていません。</p>
          <p>年末は12月25〜31日、年始は1月1〜7日です。通常期は各回の12月25日の直前と1月7日の直後、それぞれ{weeks}週間（計{counts.format(baselineDays)}日）です。曜日の偏りを抑えるため、週単位で比べています。</p>
          <p>増減率は（対象期間の1日平均 ÷ 通常期の1日平均 − 1）× 100 で、丸める前の数値から計算しています。日別の棒は各日付の{seasons}回平均です。交通量や天候などは調整していません。件数が少ない地域ほど偶然で変動しやすく、移動1回あたりの危険度や将来の事故を示すものではありません。</p>
        </details>
      </footer>
    </main>
  )
}
