import { ACCIDENT_PREFECTURES } from "@/lib/accidents/prefectures"
import { INSPECTION_CSV, INSPECTION_REPORTS, inspectionCounts } from "@/lib/accidents/school-route-inspections"
import { BRAND } from "@/lib/brand"
import { OPERATOR_SCHEMA, absoluteUrl } from "@/lib/seo"

const number = (n: number) => n.toLocaleString("ja-JP")
const national = inspectionCounts()
const url = absoluteUrl("/lp/school-route-safety#inspection-status")
const name = "小学校の通学路合同点検と都道府県別の対策状況"
const description = `2021年に始まった市町村立小学校の通学路の合同点検で、全国${number(national.required)}か所に対策が必要とされました。2026年3月末時点で、${number(national.completed2026)}か所で当初の対策が済み、残る${number(national.temporary)}か所でも暫定対策が取られていました。`

export const inspectionDataset = {
  "@type": "Dataset", "@id": url, url, name, description, inLanguage: "ja-JP",
  creator: OPERATOR_SCHEMA, dateModified: "2026-12-30", citation: INSPECTION_REPORTS,
  isAccessibleForFree: true, spatialCoverage: { "@type": "Place", name: "日本" },
  temporalCoverage: "2025-03-31/2026-03-31",
  variableMeasured: ["対策必要箇所数", "対策済箇所数（暫定を除く）", "対策済の前年差", "暫定対策の箇所数"],
  distribution: { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: absoluteUrl(INSPECTION_CSV) },
}

export function InspectionStatus() {
  return (
    <section id="inspection-status" className="scroll-mt-5 print:hidden">
      <h2 className="text-balance">{name}</h2>
      <p>{description}</p>
      <p className="mt-2">
        当初の対策が済んだ場所は、2025年3月末の{number(national.completed2025)}か所から1年間で{number(national.completed2026 - national.completed2025)}か所増えました。
      </p>
      <details className="mt-4 border-y border-ink-faint">
        <summary className="cursor-pointer py-3 font-bold text-forest-strong">47都道府県の対策状況を見る</summary>
        <p className="mb-2 text-sm leading-6">都道府県名から地域の通学路マップや点検資料を探せます。「暫定」は当初の対策が完了するまでの措置で、「対策済」の数には含めていません。</p>
        <table className="w-full text-right text-sm leading-5 tabular-nums sm:text-base">
          <caption className="pb-2 text-left text-sm">各年3月末時点の箇所数</caption>
          <thead className="sticky top-0 z-10 bg-forest-soft">
            <tr>
              <th className="py-2 text-left" scope="col">地域</th>
              <th scope="col">対象</th>
              <th scope="col">2025年<br />対策済</th>
              <th scope="col">2026年<br />対策済</th>
              <th scope="col">2026年<br />暫定</th>
            </tr>
          </thead>
          <tbody>
            {ACCIDENT_PREFECTURES.map(({ code, name, path }) => {
              const row = inspectionCounts(code)
              return (
                <tr key={code} className="border-b border-ink-faint">
                  <th scope="row" className="text-left">
                    <a className="inline-flex min-h-11 scroll-mt-20 items-center text-forest-strong" href={path + "#school-route"}>{name}</a>
                  </th>
                  <td>{number(row.required)}</td>
                  <td>{number(row.completed2025)}</td>
                  <td>{number(row.completed2026)}</td>
                  <td>{number(row.temporary)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </details>
      <a className="mt-2 inline-flex min-h-11 items-center text-forest-strong" href={INSPECTION_CSV} download>全国と都道府県の対策状況（CSV）</a>
      <p className="mt-1 text-sm leading-6 text-ink-soft">
        文部科学省・国土交通省・警察庁の公表資料を{BRAND.name}が加工しました。対象はこの合同点検で対策が必要とされた場所に限られ、現在の危険箇所の数や事故件数とは異なります。
      </p>
      <div className="flex flex-wrap gap-x-4 text-sm text-forest-strong">
        <a className="inline-flex min-h-11 items-center" href={INSPECTION_REPORTS[0]}>2025年の原表（PDF・4ページ）</a>
        <a className="inline-flex min-h-11 items-center" href={INSPECTION_REPORTS[1]}>2026年の原表（PDF）</a>
      </div>
    </section>
  )
}
