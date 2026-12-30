import { redirect } from "next/navigation"
import { createServerClient } from "@/lib/supabase-server"
import RegisterForm from "@/components/auth/register-form"
import { AuthShell } from "@/components/auth/auth-shell"
import { isDemoAccountEmail } from "@/lib/auth/demo-account"
import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "新規登録",
  description: "PathGuardian(通学路みまもりアプリ)の無料アカウント登録ページです。インストール不要で今日から使えます。",
  alternates: { canonical: "/register" },
  robots: { index: false, follow: true },
}

export default async function RegisterPage({ searchParams }: { searchParams?: Promise<{next?: string}> } = {}) {
  const next = (await searchParams)?.next
  const nextPath = next === "/safety-quest/adventure?sync=1" || next === "/safety-quest/hunter" ? next : undefined
  // Supabase クライアントを取得（Next.js 15 の async cookies() API 対応）
  const supabase = await createServerClient()

  // ログイン画面と同じく getUser で確かめる。デモを試している人は、そのまま登録へ進めるように移さない
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (user && !isDemoAccountEmail(user.email)) {
    redirect(nextPath ?? "/map")
  }

  return (
    <AuthShell title="新規登録" intro>
      <RegisterForm nextPath={nextPath} />
    </AuthShell>
  )
}
