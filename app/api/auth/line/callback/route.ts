import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { findSupabaseAuthUserByEmail, getSupabaseAdmin } from "@/lib/supabase-admin"
import { createServerClient } from "@/lib/supabase-server"
import {
  exchangeAndVerifyLineCode,
  getLineCredentials,
  syntheticLineEmail,
} from "@/lib/auth/line"
import { LINE_SUBJECT_METADATA_KEY } from "@/lib/auth/line-email"
import { getSafeNextPath } from "@/lib/auth/safe-next"
import { buildPersonalMetadataScrub } from "@/lib/privacy/personal-metadata"
import { logServerError } from "@/lib/server-error-log"

export const dynamic = "force-dynamic"

const STATE_COOKIE = "pg_line_state"
const NONCE_COOKIE = "pg_line_nonce"
const NEXT_COOKIE = "pg_line_next"

function redirectWithError(origin: string, code: string) {
  return NextResponse.redirect(new URL(`/login?error=${code}`, origin))
}

/**
 * LINEログインのコールバック。
 * state検証 → コード交換 → IDトークン検証 → Supabaseユーザーの作成/取得 →
 * magiclinkトークンでセッションCookieを発行、の順で処理する。
 */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const code = url.searchParams.get("code")
  const state = url.searchParams.get("state")

  const cookieStore = await cookies()
  const expectedState = cookieStore.get(STATE_COOKIE)?.value
  const nonce = cookieStore.get(NONCE_COOKIE)?.value
  // 開始時に保存した戻り先。改ざんされても getSafeNextPath がアプリ内パス以外を落とす
  const nextPath = getSafeNextPath(cookieStore.get(NEXT_COOKIE)?.value)

  // state/nonceは一度きり。検証前に必ず破棄してリプレイを防ぐ。
  cookieStore.delete(STATE_COOKIE)
  cookieStore.delete(NONCE_COOKIE)
  cookieStore.delete(NEXT_COOKIE)

  if (url.searchParams.get("error")) {
    // ユーザーがLINE側でキャンセルした場合など
    return NextResponse.redirect(new URL("/login", url.origin))
  }

  if (!code || !state || !expectedState || !nonce || state !== expectedState) {
    return redirectWithError(url.origin, "line_state_mismatch")
  }

  const credentials = getLineCredentials()
  if (!credentials) {
    return redirectWithError(url.origin, "line_not_configured")
  }

  try {
    const profile = await exchangeAndVerifyLineCode({
      code,
      redirectUri: new URL("/api/auth/line/callback", url.origin).toString(),
      channelId: credentials.channelId,
      channelSecret: credentials.channelSecret,
      nonce,
    })

    const email = profile.email?.toLowerCase() ?? syntheticLineEmail(profile.userId, credentials.channelSecret)
    const admin = getSupabaseAdmin()

    // 既存ユーザーなら email_exists で失敗する(その場合は後段で本人性を検証する)
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      app_metadata: { [LINE_SUBJECT_METADATA_KEY]: profile.userId },
    })
    if (createError) {
      const isExisting =
        createError.code === "email_exists" ||
        /already.*registered/i.test(createError.message)
      if (!isExisting) throw createError
    }

    const account = createError ? await findSupabaseAuthUserByEmail(email) : created?.user
    if (!account?.id || account.email?.toLowerCase() !== email) {
      return redirectWithError(url.origin, "line_email_in_use")
    }
    const linkedSubject = account.app_metadata?.[LINE_SUBJECT_METADATA_KEY]
    if (linkedSubject !== profile.userId) {
      // 旧コールバックはメールを確認済みとして作成していた。検証済み LINE ID から
      // HMAC で導出した合成メールと一致する確認済みアカウントだけを移行する。
      if (!createError || profile.email !== undefined || !account.email_confirmed_at || linkedSubject !== undefined) {
        console.warn("LINE login blocked: no matching verified LINE binding")
        return redirectWithError(url.origin, "line_email_in_use")
      }

      const { data: updated, error: updateError } = await admin.auth.admin.updateUserById(account.id, {
        app_metadata: { [LINE_SUBJECT_METADATA_KEY]: profile.userId },
      })
      if (updateError || updated?.user?.id !== account.id || updated.user.email !== email ||
          updated.user.app_metadata?.[LINE_SUBJECT_METADATA_KEY] !== profile.userId) {
        throw new Error("LINE legacy account binding was not confirmed")
      }
    }

    // generateLink changes the account's recovery token. Call it only after validating the binding.
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email })
    if (linkError) throw linkError
    const tokenHash = linkData.properties?.hashed_token
    if (!tokenHash || linkData.user?.id !== account.id || linkData.user.email?.toLowerCase() !== email ||
        linkData.user.app_metadata?.[LINE_SUBJECT_METADATA_KEY] !== profile.userId) {
      throw new Error("LINE login link could not be verified for the bound account")
    }

    const supabase = await createServerClient()
    const { data: sessionData, error: verifyError } = await supabase.auth.verifyOtp({
      type: "email",
      token_hash: tokenHash,
    })
    if (verifyError) throw verifyError

    // 以前のログインで保存していた表示名・アイコンを消す(失敗してもログインは成立させる)
    const scrub = buildPersonalMetadataScrub(sessionData.user?.user_metadata)
    if (sessionData.user && scrub) {
      const { error: scrubError } = await admin.auth.admin
        .updateUserById(sessionData.user.id, { user_metadata: scrub })
        .catch((caught: unknown) => ({ error: caught }))
      if (scrubError) console.error("LINE login: failed to remove stored profile name/icon")
    }

    return NextResponse.redirect(new URL(nextPath, url.origin))
  } catch (error) {
    logServerError("auth/line/callback", error)
    return redirectWithError(url.origin, "line_login_failed")
  }
}
