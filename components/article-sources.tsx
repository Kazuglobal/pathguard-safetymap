// 資料名・発行日などの記載を残し、出典欄に実際に書かれた Web URL だけをリンクにする。
const sourceUrl = /(https?:\/\/[a-zA-Z0-9./_%?&=#~+:-]+)/g

export function ArticleSources({ sources }: { sources: readonly string[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-gray-600 [overflow-wrap:anywhere]">
      {sources.map((source, index) => (
        <li key={index}>
          {source.split(sourceUrl).map((part, i) => {
            if (i % 2 === 0 || !URL.canParse(part)) return part
            return <a key={i} href={part} className="text-emerald-800 underline underline-offset-2">{part}</a>
          })}
        </li>
      ))}
    </ul>
  )
}
