import { Fragment } from "react"

/** 読点のあとで区切る(1行の見出しを、狭い画面でも言葉の途中で折らないため) */
export const atCommas = (text: string): string[] => text.split(/(?<=、)/)

/** 見出し。言葉の途中で折れないように、区切りごとに inline-block にする */
export function Phrases({ parts, breakAfter }: { parts: readonly string[]; breakAfter?: number }) {
  return parts.map((part, index) => (
    <Fragment key={part}>
      <span className="inline-block">{part}</span>
      {index === breakAfter && <br />}
    </Fragment>
  ))
}
