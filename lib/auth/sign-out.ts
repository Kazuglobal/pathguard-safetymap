import type { SupabaseClient } from "@supabase/supabase-js"

import { isDemoAccountEmail } from "@/lib/auth/demo-account"

type AuthClient = { auth: Pick<SupabaseClient["auth"], "getSession" | "signOut"> }

async function isDemoSession(supabase: AuthClient): Promise<boolean> {
  const { data } = await supabase.auth.getSession()
  return isDemoAccountEmail(data.session?.user?.email)
}

/**
 * ログアウトする。ふつうは全部の端末から(Supabase の既定)。
 * デモは来た人みんなで同じアカウントを使うので、この端末だけにする(ほかの人が試しているデモは続けられる)。
 */
export async function signOut(supabase: AuthClient) {
  return supabase.auth.signOut({ scope: (await isDemoSession(supabase)) ? "local" : "global" })
}

/** デモでログイン中なら、この端末のデモを終える。自分のアカウントのログインには触らない。 */
export async function endDemoSession(supabase: AuthClient): Promise<void> {
  if (await isDemoSession(supabase)) await supabase.auth.signOut({ scope: "local" })
}
