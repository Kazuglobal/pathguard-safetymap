import 'server-only'

import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import type { Database } from "./database.types"

// The service-role client is deliberately narrowed to Auth. D1/R2 are the only
// production data and media paths after cutover.
export type SupabaseAuthAdminClient = Pick<SupabaseClient<Database>, "auth">
let _supabaseAdmin: SupabaseAuthAdminClient | null = null

function getAdminConfiguration() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set")
  }
  return { url, key }
}

export function getSupabaseAdmin(): SupabaseAuthAdminClient {
  if (!_supabaseAdmin) {
    const { url, key } = getAdminConfiguration()
    _supabaseAdmin = createClient<Database>(url, key, {
      auth: { persistSession: false },
    })
  }
  return _supabaseAdmin
}

const MAX_AUTH_SEARCH_RESULTS = 20
const authSearchSchema = z.object({
  users: z.array(z.object({
    id: z.string().uuid(),
    email: z.string().nullish(),
    email_confirmed_at: z.string().nullish(),
    app_metadata: z.record(z.unknown()).nullish(),
  })).max(MAX_AUTH_SEARCH_RESULTS),
})

/** Resolve an email collision without generating or replacing any login tokens. */
export async function findSupabaseAuthUserByEmail(email: string) {
  const { url, key } = getAdminConfiguration()
  const endpoint = new URL("/auth/v1/admin/users", url)
  const normalizedEmail = email.toLowerCase()
  // GoTrue supports filtering this REST endpoint. The JS SDK exposes pagination only.
  // GoTrue's filter searches by substring and can also match display names.
  endpoint.searchParams.set("filter", normalizedEmail.replace(/[\\%_]/g, "\\$&"))
  endpoint.searchParams.set("page", "1")
  endpoint.searchParams.set("per_page", String(MAX_AUTH_SEARCH_RESULTS))
  const response = await fetch(endpoint, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5_000),
  })
  if (!response.ok) throw Object.assign(new Error("Supabase Auth user lookup failed"), { status: response.status })

  const { users } = authSearchSchema.parse(await response.json())
  const matches = users.filter((user) => user.email?.toLowerCase() === normalizedEmail)
  return matches.length === 1 ? matches[0] : null
}
