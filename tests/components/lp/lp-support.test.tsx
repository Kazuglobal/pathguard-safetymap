import { render, screen } from "@testing-library/react"
import React from "react"
import { describe, expect, it, vi } from "vitest"

vi.mock("next/image", () => ({
  default: (props: React.ComponentProps<"img"> & { fill?: boolean; priority?: boolean }) => {
    const { fill: _fill, priority: _priority, ...rest } = props
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    return <img {...rest} />
  },
}))
vi.mock("@/components/lp/six/font", () => ({ lpMincho: { variable: "" } }))

const URL_OK = "https://ofuse.me/example"

/**
 * lib/brand.ts の URL を差しかえて、応援ページまわりを読み直す。
 * 呼ぶたびに差しかえ直すので、あとで vi.doUnmock はしない(次の差しかえと同時に処理され、順番しだいで本物の URL にもどる)
 */
async function load(ofuseUrl: string | null) {
  vi.resetModules()
  vi.doMock("@/lib/brand", async (original) => {
    const actual = await original<typeof import("@/lib/brand")>()
    return { ...actual, BRAND: { ...actual.BRAND, ofuseUrl } }
  })
  const [page, footer, support, sitemap] = await Promise.all([
    import("@/app/lp/support/page"),
    import("@/components/lp/lp-cta-footer"),
    import("@/lib/lp-support"),
    import("@/app/sitemap"),
  ])
  return { ...page, ...footer, ...support, sitemap: sitemap.default }
}

describe("応援ページ(/lp/support)", () => {
  it("OFUSE の URL があれば、ボタンが新しいタブで OFUSE を開き、LP とサイトマップから案内する", async () => {
    const { default: Page, metadata, LpCtaFooter, sitemap } = await load(URL_OK)
    const { unmount } = render(<Page />)
    const buttons = screen.getAllByRole("link", { name: /OFUSEで応援する/ })
    expect(buttons.length).toBeGreaterThan(0)
    for (const button of buttons) {
      expect(button).toHaveAttribute("href", URL_OK)
      expect(button).toHaveAttribute("target", "_blank")
      expect(button.getAttribute("rel")).toContain("noopener")
    }
    expect(metadata.robots).toBeUndefined()
    unmount()

    render(<LpCtaFooter />)
    const links = screen.getAllByRole("link", { name: "運営を応援する" })
    expect(links).toHaveLength(2)
    for (const link of links) expect(link).toHaveAttribute("href", "/lp/support")
    expect(sitemap().filter((entry) => entry.url.endsWith("/lp/support"))).toHaveLength(1)
  })

  it("URL が決まるまでは、準備中と出して、どこからも案内せず検索にも出さない", async () => {
    const { default: Page, metadata, LpCtaFooter, sitemap } = await load(null)
    const { unmount } = render(<Page />)
    expect(screen.queryByRole("link", { name: /OFUSEで応援する/ })).not.toBeInTheDocument()
    expect(screen.getAllByText(/準備中/).length).toBeGreaterThan(0)
    expect(metadata.robots).toMatchObject({ index: false })
    unmount()

    render(<LpCtaFooter />)
    expect(screen.queryByRole("link", { name: "運営を応援する" })).not.toBeInTheDocument()
    expect(sitemap().some((entry) => entry.url.endsWith("/lp/support"))).toBe(false)
  })

  it("送る前に知っておくこと(税の控除・無料のまま・子どもだけで送らない)を書く", async () => {
    const { default: Page } = await load(URL_OK)
    const { container } = render(<Page />)
    expect(container.textContent).toContain("寄付金控除の対象にはなりません")
    expect(container.textContent).toContain("すべての機能を無料で使えます")
    expect(container.textContent).toContain("お子さまだけで送らないで")
  })

  it.each(["http://ofuse.me/x", "https://ofuse.me.evil.example/x", "https://ofuse.me/", "javascript:alert(1)", "ofuse"])(
    "OFUSE の自分のページではない URL(%s)は使わない",
    async (value) => {
      const { ofusePageUrl } = await load(null)
      expect(ofusePageUrl(value)).toBeNull()
    },
  )
})
