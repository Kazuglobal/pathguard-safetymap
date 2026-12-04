/**
 * LINE ログインのアカウントに割り当てる合成メールの決まり(画面からも読めるよう、node:crypto を使う lib/auth/line.ts と分けた)。
 * LINE ログインはメールアドレス(LINE から届いたもの、無ければこの合成メール)でアカウントを探すので、
 * LINE のアカウントのメールアドレスは変えない(変えると、次の LINE ログインで別の空のアカウントができる)
 */
export const LINE_SYNTHETIC_EMAIL_DOMAIN = "line.auth.local"
export const LINE_SUBJECT_METADATA_KEY = "pathguard_line_subject"

export function isLineSyntheticEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase().endsWith(`@${LINE_SYNTHETIC_EMAIL_DOMAIN}`))
}

/** アカウント設定の表示に用いる。ログイン時は LINE の本人性を別途サーバーで検証する。 */
export function isLineAccount(user: { email?: string | null; app_metadata?: Record<string, unknown> | null } | null | undefined): boolean {
  if (!user) return false
  const subject = user.app_metadata?.[LINE_SUBJECT_METADATA_KEY]
  return isLineSyntheticEmail(user.email) || (typeof subject === "string" && subject.length > 0)
}
