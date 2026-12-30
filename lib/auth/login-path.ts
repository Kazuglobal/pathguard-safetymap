import { getSafeNextPath } from "@/lib/auth/safe-next"

/** 自分でログアウトしたあとの行き先。どの画面からログアウトしても同じにする */
export const LOGGED_OUT_PATH = "/login?loggedOut=1"

/**
 * 保護された画面からログイン画面へ送るときの URL。
 * ログイン後に元の画面へ戻れるよう、戻り先(next)を必ず付ける。
 * 戻り先がアプリ内のパスとして不正なら next は付けない。
 */
export function loginPathFor(nextPath: string): string {
  const safe = getSafeNextPath(nextPath, "")
  return safe ? `/login?next=${encodeURIComponent(safe)}` : "/login"
}

/**
 * ログインのあとの移動。ページごと読み込み、戻るボタンでログイン画面に戻らないようにする。
 * 地図などのリンクから転送されて来た画面では、ルーターが「そのページはログイン画面へ移る」という記録を数分使い回す。
 * router.replace だとサーバーに聞き直さず、ログインできていてもログイン画面に残る(Next.js 16.3 で確認)。
 */
export function openAfterLogin(path: string): void {
  window.location.replace(getSafeNextPath(path))
}
