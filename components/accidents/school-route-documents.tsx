import { explorerPath } from '@/lib/accidents/explorer-url'
import { DEFAULT_FILTERS } from '@/lib/accidents/places'
import { schoolRouteSources } from '@/lib/accidents/school-route-sources'
import { weekdayAreaId } from '@/lib/accidents/weekday-area'

const link = 'inline-flex min-h-11 items-center py-2 text-forest-strong underline underline-offset-4'
type Source = ReturnType<typeof schoolRouteSources>[number]

function DocumentLinks({ source, compare }: { source: Source; compare: boolean }) {
  const { code, name, label, url } = source
  const sourceLink = <a className={`${link} font-bold`} href={url}>{name}の{label}</a>
  if (!compare) return sourceLink

  // 資料で扱う学校や地点と区別し、地図も統計も自治体全体を開く。
  const map = explorerPath({
    area: { prefecture: code.slice(0, 2), municipality: code },
    filters: DEFAULT_FILTERS, placeId: '',
  })
  return (
    <div role="group" aria-label={`${name}の通学路資料と事故統計`} className="min-w-0">
      {sourceLink}
      <div className="flex flex-wrap gap-x-5 text-sm leading-6">
        <a className={link} href={map}>{name}の交通事故マップ</a>{' '}
        <a className={link} href={'#' + weekdayAreaId(code)} aria-label={`${name}の平日朝と午後の件数`}>平日朝と午後の件数</a>
      </div>
    </div>
  )
}

/** 全ての資料を最初のHTMLに含める。地域が多くても一覧の移動を妨げないようにする。 */
export function SchoolRouteDocuments({ code, name, compare = false }: { code: string; name: string; compare?: boolean }) {
  const [example, ...others] = schoolRouteSources(code)
  return (
    <div className="contents">
      <DocumentLinks source={example} compare={compare} />
      {others.length > 0 && (
        <details className="col-span-full text-sm leading-6">
          <summary className="min-h-11 cursor-pointer py-2.5 font-bold text-forest-strong">
            {name}のほかの資料（{others.length}件）
          </summary>
          <ul className="mb-2 grid items-start gap-x-5 gap-y-1 border-l-2 border-forest/20 pl-3 sm:grid-cols-2">
            {others.map(source => (
              <li key={source.code} className={compare ? 'border-t border-ink-faint py-1' : undefined}>
                <DocumentLinks source={source} compare={compare} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
