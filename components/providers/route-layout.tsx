"use client"

import type { ReactNode } from "react"
import dynamic from "next/dynamic"
import { usePathname } from "next/navigation"
import { BRAND } from "@/lib/brand"

// 地図・統計や団体紹介で、使わない認証・通知・アプリのナビをダウンロードしない。
// アプリ側は従来どおりサーバーでも本文を描画する。
const AppLayout = dynamic(() => import("./layout-provider").then(module => module.LayoutProvider))

export function RouteLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  if (pathname === BRAND.operator.detailsHref || pathname === "/accidents" || pathname.startsWith("/accidents/")) {
    return <>{children}</>
  }
  return <AppLayout>{children}</AppLayout>
}
