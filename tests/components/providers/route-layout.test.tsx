import type { ReactNode } from "react"
import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { RouteLayout } from "@/components/providers/route-layout"
import { BRAND } from "@/lib/brand"

let pathname = "/accidents"
const loaded = vi.hoisted(() => vi.fn())
vi.mock("next/navigation", () => ({ usePathname: () => pathname }))
vi.mock("@/components/providers/layout-provider", () => {
  loaded()
  return { LayoutProvider: ({ children }: { children: ReactNode }) => <div data-testid="app">{children}</div> }
})

describe("公開地図からアプリへの移動", () => {
  it("独立したページは即座に表示し、アプリに移る時点で初めて共通の処理を読み込む", async () => {
    const page = () => <RouteLayout><main>{pathname}</main></RouteLayout>
    pathname = "/accidents"
    const { rerender } = render(page())
    for (const path of ["/accidents", "/accidents/replay", "/accidents/prefectures/13", BRAND.operator.detailsHref]) {
      pathname = path
      rerender(page())
      expect(screen.getByRole("main").textContent).toBe(path)
      expect(screen.queryByTestId("app")).not.toBeInTheDocument()
    }
    expect(loaded).not.toHaveBeenCalled()

    for (const path of ["/landing", "/login", "/map", "/accidents-other", "/lp/school-route-safety"]) {
      pathname = path
      rerender(page())
      expect(await screen.findByTestId("app")).toHaveTextContent(path)
    }
    expect(loaded).toHaveBeenCalledTimes(1)

    pathname = "/accidents"
    rerender(page())
    expect(screen.queryByTestId("app")).not.toBeInTheDocument()
    expect(screen.getByRole("main")).toHaveTextContent(pathname)
  })
})
