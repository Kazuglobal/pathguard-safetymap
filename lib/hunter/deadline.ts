// =============================================
// きけんハンター 解析全体の持ち時間 (純粋ロジック)
// 「さがす」と「見直す」の 2 回に分けても、画面が待つ 95 秒(hunter-game.tsx の ANALYZE_TIMEOUT_MS)を
// 超えないように、残り時間から 1 回ごとの上限を決める。
// =============================================

/** 解析全体の持ち時間。画面の 95 秒より短くし、保存や通信の分を残す。 */
export const ANALYZE_BUDGET_MS = 88_000

export interface Deadline {
  /** 残り時間(ミリ秒)。過ぎていれば 0。 */
  remaining(): number
  /** この依頼に使える上限。残りが min 未満なら null(始めない)。 */
  allow(wantMs: number, minMs: number): number | null
}

export function createDeadline(budgetMs: number = ANALYZE_BUDGET_MS, now: () => number = Date.now): Deadline {
  const end = now() + budgetMs
  const remaining = () => Math.max(0, end - now())
  return {
    remaining,
    allow: (wantMs, minMs) => {
      const left = remaining()
      return left < minMs ? null : Math.min(wantMs, left)
    },
  }
}
