"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Map,
  User,
  LogOut,
  UserCheck,
  Route,
  Newspaper,
  BarChart3,
  Search,
} from "lucide-react"
import { motion, useReducedMotion } from "framer-motion"
import { NotificationBell } from "@/components/notifications/notification-bell"
import { useIsMobile } from "@/hooks/use-mobile"
import { isProtectedPath } from "@/lib/auth/protected-paths"
import { ReportBottomSheet } from "@/components/report/report-bottom-sheet"
import { REPORT_SHEET_TITLE } from "@/lib/report-entry"
import { tankenTokens } from "@/lib/design/tanken"
import { BrandLogo } from "@/components/brand/brand-logo"
import type { AuthStatus } from "@/components/providers/auth-context"

const C = tankenTokens.color

interface NavigationProps {
  user?: any
  isAdmin?: boolean
  /** 省略時は user の有無から決める(テストや単体利用向け) */
  authStatus?: AuthStatus
  /** 表示名(lib/user-display-name.ts)。未設定なら名前は出さない */
  displayName?: string | null
  onLogout: () => void | Promise<void>
  isLoggingOut?: boolean
  hideTopNavMobile?: boolean
  isOverlay?: boolean
  /** スマホの下部タブバーを出さない（地図。lib/navigation-visibility.ts） */
  hideBottomNavMobile?: boolean
}

type NavItem = {
  key: string
  href: string
  label: string
  /** スマホの下部タブバーで2行に分けて出すとき(1行では幅に入らない名前) */
  mobileLabelLines?: readonly string[]
  icon: LucideIcon
  description?: string
  emphasize?: boolean
  isAction?: boolean
}

/** ルペ(虫めがねの相棒)のミニ顔 — ボトムナビ中央ボタン用 */
function LupeFace({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 124 124" aria-hidden="true">
      {/* もち手(木) */}
      <g transform="rotate(43 88 88)">
        <rect x={83} y={80} width={13} height={34} rx={6.5} fill="#C98A4B" stroke={C.ink} strokeWidth={3} />
      </g>
      {/* レンズ外輪(みどり) */}
      <circle cx={62} cy={62} r={34} fill={C.primary} stroke={C.ink} strokeWidth={3.4} />
      {/* レンズ面(クリーム) */}
      <circle cx={62} cy={62} r={26.5} fill="#FFF9EC" stroke={C.ink} strokeWidth={2} />
      <path d="M44 50 q6 -10 18 -12" stroke="#fff" strokeWidth={5} strokeLinecap="round" fill="none" opacity={0.75} />
      {/* ほっぺ・目・くち */}
      <circle cx={47} cy={68} r={4.6} fill={C.berry} opacity={0.4} />
      <circle cx={77} cy={68} r={4.6} fill={C.berry} opacity={0.4} />
      <g fill={C.ink}>
        <circle cx={52} cy={60} r={5.4} />
        <circle cx={72} cy={60} r={5.4} />
        <circle cx={50.2} cy={58} r={1.8} fill="#fff" />
        <circle cx={70.2} cy={58} r={1.8} fill="#fff" />
      </g>
      <path d="M52 71 q10 10 20 0" stroke={C.ink} strokeWidth={3.6} strokeLinecap="round" fill="none" />
      {/* 安全帽(黄) */}
      <path
        d="M40 36 Q42 18 62 18 Q82 18 84 36 L84 39 Q62 32 40 39 Z"
        fill={C.sun}
        stroke={C.ink}
        strokeWidth={3.2}
        strokeLinejoin="round"
      />
      <path
        d="M36 38.5 Q62 30 88 38.5 Q90 43 86 43.5 Q62 37 38 43.5 Q34 43 36 38.5 Z"
        fill={C.sunDeep}
        stroke={C.ink}
        strokeWidth={3}
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Navigation({
  user,
  isAdmin = false,
  authStatus,
  displayName = null,
  onLogout,
  isLoggingOut = false,
  hideTopNavMobile = false,
  isOverlay = false,
  hideBottomNavMobile = false,
}: NavigationProps) {
  const pathname = usePathname()
  const [isReportOpen, setIsReportOpen] = React.useState(false)
  const reduce = useReducedMotion()
  const isMobile = useIsMobile()
  const resolvedAuthStatus: AuthStatus = authStatus ?? (user ? "authenticated" : "unauthenticated")

  const mainNavItems: NavItem[] = [
    {
      key: "home",
      href: "/landing",
      label: "ホーム",
      icon: Newspaper,
      description: "ヒヤリハット・ニュースフィード",
    },
    {
      key: "map",
      href: "/map",
      label: "マップ",
      icon: Map,
      description: "危険箇所を地図で確認",
    },
    {
      key: "report-action",
      href: "#report",
      // 中央のボタンとシートの名前(UIUX改装 項目5)。中身はヒヤリハット報告・不審者アラート・きけんハンター
      label: REPORT_SHEET_TITLE,
      // 1行では幅に入らないので「・」のあとで2行に分ける(名前を変えても見える名前と読み上げがずれないよう、同じ定数から作る)
      mobileLabelLines: REPORT_SHEET_TITLE.split(/(?<=・)/),
      icon: Search,
      description: "危険を知らせる・写真で危険をさがす",
      emphasize: true,
      isAction: true,
    },
    {
      key: "routes",
      href: "/routes",
      label: "通学路",
      icon: Route,
      description: "通学路を管理",
    },
    {
      key: "activity",
      href: "/mypage",
      label: "マイページ",
      icon: User,
      description: "自分の記録・あそぶ・設定",
    },
  ]

  const secondaryNavItems: NavItem[] = [
    {
      key: "report-stats",
      href: "/report",
      label: "報告一覧",
      icon: BarChart3,
      description: "危険報告の統計",
    },
  ]

  const adminNavItems: NavItem[] = isAdmin
    ? [
        {
          key: "admin-dashboard",
          href: "/admin/dashboard",
          label: "管理ダッシュボード",
          icon: BarChart3,
          description: "管理者向けツール",
        },
      ]
    : []

  const desktopNavItems = [...mainNavItems.filter((i) => !i.isAction), ...secondaryNavItems, ...adminNavItems]
  const bottomNavItems = mainNavItems

  // /hazard-game, /missions はすべて「マイページ」タブをアクティブにする
  const activityPaths = ["/mypage", "/hazard-game", "/safety-quest/hunter", "/missions"]

  const isActivePath = (item: NavItem) => {
    if (item.isAction) return false

    if (item.key === "activity") {
      return activityPaths.some((p) => pathname === p || pathname.startsWith(`${p}/`))
    }
    if (item.href === "/landing" && pathname === "/") {
      return true
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`)
  }

  const topNavClass = cn(
    "z-50 border-b",
    isOverlay ? "hidden md:block md:fixed md:top-0 md:inset-x-0" : "sticky top-0",
    hideTopNavMobile && "hidden md:block"
  )

  return (
    <>
      <nav
        className={topNavClass}
        style={{
          background: "rgba(251,245,233,.92)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          borderColor: tankenTokens.border.faint,
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 md:px-3 lg:px-8">
          <div className="flex justify-between items-center h-16">
            {/* ブランド */}
            <div className="flex items-center">
              {/* 紹介HP・ログインの画面と同じロゴ(UIUX改装 項目3) */}
              <Link
                href="/landing"
                aria-label="PathGuardian のホーム"
                className={`group flex items-center rounded-full px-1 ${tankenTokens.cls.focus}`}
              >
                <BrandLogo size="md" />
              </Link>
            </div>

            {/* デスクトップ用ナビゲーション */}
            <div className="hidden md:flex items-center gap-0.5 lg:gap-1">
              {desktopNavItems.map((item) => {
                const Icon = item.icon
                const active = isActivePath(item)
                return (
                  <Link key={item.href} href={item.href} rel={isProtectedPath(item.href) ? "nofollow" : undefined}>
                    <span
                      className={cn(
                        "relative inline-flex h-10 flex-col items-center justify-center gap-0.5 rounded-full px-1.5 text-xs font-bold transition-colors whitespace-nowrap xl:flex-row xl:gap-1.5 xl:px-4 xl:text-sm",
                        isAdmin ? "max-lg:px-1" : "lg:flex-row lg:gap-1.5 lg:px-3 lg:text-sm",
                        item.key === "admin-dashboard" && "max-lg:w-24 max-lg:px-0.5 max-lg:whitespace-normal max-lg:text-center max-lg:leading-tight max-lg:[&_svg]:hidden",
                        active ? "" : "hover:bg-[rgba(67,57,43,.06)]"
                      )}
                      style={{
                        color: active ? "#fff" : C.inkSoft,
                      }}
                    >
                      {active && (
                        <motion.span
                          layoutId="activeTopTab"
                          className="absolute inset-0 rounded-full"
                          style={{ background: C.primary, boxShadow: "0 2px 0 " + C.primaryStrong }}
                          transition={reduce ? { duration: 0 } : tankenTokens.spring}
                        />
                      )}
                      <Icon className="relative h-4 w-4" strokeWidth={2.5} />
                      <span className="relative">{item.label}</span>
                      {item.key === "admin-dashboard" && (
                        <UserCheck className="relative hidden h-3 w-3 xl:block" />
                      )}
                    </span>
                  </Link>
                )
              })}
              {/* デスクトップ: 「知らせる・さがす」ボタン(スマホの中央のボタンと同じシートを開く。UIUX改装 項目5) */}
              <button
                type="button"
                onClick={() => setIsReportOpen(true)}
                className={cn(
                  "chunky-press ml-1 lg:ml-2 inline-flex h-10 items-center gap-1.5 lg:gap-2 rounded-full border-2 px-3 lg:px-4 text-xs lg:text-sm font-black text-white whitespace-nowrap",
                  tankenTokens.cls.focus
                )}
                style={{
                  background: C.accent,
                  borderColor: "rgba(67,57,43,.18)",
                  boxShadow: tankenTokens.shadow.pressAccent,
                }}
              >
                <Search className="hidden h-4 w-4 lg:block" strokeWidth={2.8} aria-hidden="true" />
                {REPORT_SHEET_TITLE}
              </button>
            </div>

            {/* 右側アクション */}
            <div className="flex items-center space-x-3 md:max-lg:space-x-1">
              {/* ホームと地図のスマホでは、この上のナビは隠れている。そのときはホームのヘッダーのベルだけが通知を読む */}
              {user && <NotificationBell isLoggedIn={!(hideTopNavMobile && isMobile)} />}
              {resolvedAuthStatus === "loading" ? (
                // ログイン状態の確定前は「ログイン/新規登録」を出さない(確定後に差し替わるチラつき防止)
                <div className="hidden sm:flex items-center" data-testid="auth-placeholder">
                  <span
                    className="block h-8 w-28 animate-pulse rounded-full"
                    style={{ background: "rgba(67,57,43,.08)" }}
                    aria-hidden="true"
                  />
                  <span className="sr-only">ログイン状態を確認しています</span>
                </div>
              ) : user ? (
                <div className="hidden sm:flex items-center space-x-3 md:max-lg:space-x-1">
                  <div className="flex flex-col items-end whitespace-nowrap text-sm leading-tight user-info" data-testid="user-info">
                    {displayName ? (
                      <>
                        <span className="max-w-24 truncate font-bold md:max-lg:max-w-16" title={displayName} style={{ color: C.ink }}>
                          {displayName}
                        </span>
                        <span className="text-xs" style={{ color: C.inkSoft }}>ログイン中</span>
                      </>
                    ) : (
                      <span className="text-xs font-bold" style={{ color: C.inkSoft }}>ログイン中</span>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onLogout}
                    disabled={isLoggingOut}
                    data-testid="logout-button"
                    aria-label="ログアウト"
                    aria-busy={isLoggingOut}
                    className="text-gray-500 hover:text-red-600 hover:bg-red-50"
                  >
                    <LogOut className="w-4 h-4" />
                  </Button>
                </div>
              ) : (
                <div className="hidden sm:flex items-center space-x-2">
                  <Link href="/login">
                    <Button variant="ghost" size="sm">
                      ログイン
                    </Button>
                  </Link>
                  <Link href="/register">
                    <Button
                      size="sm"
                      className="rounded-full font-bold text-white"
                      style={{ background: C.primary }}
                    >
                      新規登録
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* モバイルボトムナビ(たんけんノートの持ち手) */}
      {!hideBottomNavMobile && (
      <nav
        className="fixed inset-x-0 bottom-0 z-50 border-t md:hidden"
        style={{
          background: "rgba(255,253,247,.94)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
          borderColor: tankenTokens.border.faint,
          boxShadow: "0 -1px 0 rgba(67,57,43,.04), 0 -12px 30px -18px rgba(67,57,43,.35)",
        }}
      >
        <div
          className="mx-auto flex h-[4.5rem] max-w-3xl items-stretch px-2"
          style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          {bottomNavItems.map((item) => {
            const Icon = item.icon
            const active = isActivePath(item)

            if (item.isAction) {
              return (
                <button
                  key={item.key}
                  type="button"
                  className={cn(
                    "relative flex min-w-0 flex-1 flex-col items-center justify-end gap-0.5 pb-2 text-[12px] font-black leading-tight",
                    tankenTokens.cls.focus
                  )}
                  style={{ color: C.inkSoft }}
                  aria-label={item.label}
                  onClick={() => setIsReportOpen(true)}
                >
                  <motion.span
                    whileTap={reduce ? undefined : { scale: 0.9, y: 3 }}
                    transition={tankenTokens.spring}
                    className="absolute -top-6 flex h-[3.5rem] w-[3.5rem] items-center justify-center rounded-full border-2"
                    style={{
                      background: C.sun,
                      borderColor: "rgba(67,57,43,.22)",
                      boxShadow: `${tankenTokens.shadow.pressSun}, 0 10px 22px -10px rgba(226,168,18,.7)`,
                    }}
                  >
                    <LupeFace size={40} />
                  </motion.span>
                  {item.mobileLabelLines ? (
                    // 2行にしても中央の丸と重ならないよう、行の高さを詰める
                    <span className="mt-auto block text-center leading-none" aria-hidden="true">
                      {item.mobileLabelLines.map((line) => (
                        <span key={line} className="block whitespace-nowrap">{line}</span>
                      ))}
                    </span>
                  ) : (
                    <span className="mt-auto block max-w-[72px] truncate whitespace-nowrap text-center">
                      {item.label}
                    </span>
                  )}
                </button>
              )
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                rel={isProtectedPath(item.href) ? "nofollow" : undefined}
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[12px] leading-tight",
                  active ? "font-black" : "font-bold",
                  tankenTokens.cls.focus
                )}
                style={{ color: active ? C.primaryStrong : C.inkSoft }}
                aria-label={item.label}
                aria-current={active ? "page" : undefined}
              >
                <span className="relative flex h-9 w-14 items-center justify-center">
                  {active && (
                    <motion.span
                      layoutId="activeBottomTab"
                      className="absolute inset-0 rounded-full"
                      style={{ background: C.primarySoft }}
                      transition={reduce ? { duration: 0 } : tankenTokens.spring}
                    />
                  )}
                  <Icon
                    className="relative h-[1.35rem] w-[1.35rem]"
                    strokeWidth={active ? 2.6 : 2.2}
                  />
                </span>
                <span className="block max-w-[72px] truncate whitespace-nowrap text-center">
                  {item.label}
                </span>
              </Link>
            )
          })}
        </div>
      </nav>
      )}

      {/* 報告BottomSheet */}
      <ReportBottomSheet open={isReportOpen} onOpenChange={setIsReportOpen} />
    </>
  )
}
