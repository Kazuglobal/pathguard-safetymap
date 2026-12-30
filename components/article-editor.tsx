import { BRAND } from "@/lib/brand"
import { articleEditor, type ArticleSection } from "@/lib/seo-generator"

const link = "font-medium text-emerald-800 underline underline-offset-4"

export function ArticleByline({ section }: { section: ArticleSection }) {
  const { name, href } = articleEditor(section)
  return (
    <p className="mb-2 text-sm leading-6 text-gray-600">
      編集　<a className={link} rel="author" href={href}>{name}</a>
    </p>
  )
}

export function ArticleEditor({ section }: { section: ArticleSection }) {
  const { name } = articleEditor(section)
  const news = section === "school-route-news"
  return (
    <section id="editor" aria-labelledby="editor-title" className="mt-8 scroll-mt-28 space-y-2 border-t border-gray-200 pt-5 text-sm leading-6 text-gray-700">
      <h2 id="editor-title" className="text-base font-bold text-gray-900">編集と出典</h2>
      <p>
        <strong>{name}</strong>
        {news
          ? "は、通学路で起きた事故や地域の見守りに関する報道・公表資料をもとに、家庭で話し合うポイントをまとめています。"
          : "は、交通安全や防犯の統計、制度、地域の取り組みを取り上げ、親子でできる対策を紹介しています。"}
      </p>
      <p>
        {news
          ? "記事の「出典・参考資料」に元の発表や報道を記載しています。地域の交通事故マップでは市区町村全域の過去の人身事故を調べられます。記事の事故現場は特定していません。"
          : "記事の「出典・参考資料」から、調査の対象や集計期間を確認できます。記事と交通事故マップでは、対象年齢や期間が異なる場合があります。"}
      </p>
      <p>
        発行元は<a href={BRAND.operator.detailsHref} className={link}>{BRAND.operator.name}</a>です。
        訂正のご連絡は、記事のタイトルと該当箇所を添えて<a href="/contact" className={link}>お問い合わせ</a>からお送りください。
      </p>
    </section>
  )
}
