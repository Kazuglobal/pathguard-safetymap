import type { SupabaseClient } from "@supabase/supabase-js"

/** 使えなかったリンクで開いた URL(クエリか、# のあと)に残るもの。使えたときは、Supabase が code を消す。 */
const LEFT_BY_UNUSED_LINK = ["error", "error_code", "error_description", "code", "access_token"]

function hasUnusedLink({ search, hash }: Location): boolean {
  return [search, hash].some((part) => {
    const params = new URLSearchParams(part.replace(/^#/, ""))
    return LEFT_BY_UNUSED_LINK.some((name) => params.has(name))
  })
}

let unused: Promise<boolean> | undefined

/**
 * メールのリンクで開いたとき、そのリンクで本人を確かめられたかを覚えておく。クライアントを作ってすぐに呼ぶ。
 * リンクの処理が終わったときの URL を 1 回だけ見る。端末が遅いと、Next.js が開いたときの URL をあとから書き戻すため。
 */
export function rememberAuthLinkResult({ auth }: { auth: Pick<SupabaseClient["auth"], "getSession"> }): void {
  const check = () => hasUnusedLink(window.location)
  unused ??= auth.getSession().then(check, check)
}

/** メールのリンクから来たのに、そのリンクで本人を確かめられなかったか */
export async function isAuthLinkUnused(): Promise<boolean> {
  return (await unused) ?? hasUnusedLink(window.location)
}
