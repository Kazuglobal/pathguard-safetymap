import { schoolRouteSources } from '@/lib/accidents/school-route-sources'

const link = 'inline-flex min-h-11 items-center py-2 font-bold text-forest-strong underline underline-offset-4'

/** 全ての資料を最初のHTMLに含める。地域が多くても一覧の移動を妨げないようにする。 */
export function SchoolRouteDocuments({ code, name }: { code: string; name: string }) {
  const [example, ...others] = schoolRouteSources(code)
  return (
    <div className="contents">
      <a className={link} href={example.url}>{example.name}の{example.label}</a>
      {others.length > 0 && (
        <details className="col-span-full text-sm leading-6">
          <summary className="min-h-11 cursor-pointer py-2.5 font-bold text-forest-strong">
            {name}のほかの資料（{others.length}件）
          </summary>
          <div className="mb-2 grid items-start gap-x-5 gap-y-1 border-l-2 border-forest/20 pl-3 sm:grid-cols-2">
            {others.map(source => (
              <a className={link} key={source.code} href={source.url}>{source.name}の{source.label}</a>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
