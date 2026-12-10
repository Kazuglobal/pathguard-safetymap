import 'server-only'

import type { User } from '@supabase/supabase-js'

/**
 * Supabase Auth で確認したユーザーに、サーバー側の許可リストを適用する。
 */
export function isAdminUser(user: Pick<User, 'email' | 'email_confirmed_at'> | null | undefined): boolean {
  if (!user?.email || !user.email_confirmed_at) return false
  const email = user.email.toLowerCase()
  return (process.env.ADMIN_EMAILS ?? '').split(',')
    .some((configuredEmail) => configuredEmail.trim().toLowerCase() === email)
}
