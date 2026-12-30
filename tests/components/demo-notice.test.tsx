import { act, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"

import { DemoNotice, showDemoNotice, showDemoNoticeAfterLoad } from "@/components/auth/demo-notice"
import { Toaster } from "@/components/ui/toaster"
import { PRODUCT_FACTS } from "@/lib/product-facts"

const openPage = () => render(<><DemoNotice /><Toaster /></>)

describe("デモは共用だと伝えるお知らせ", () => {
  beforeEach(() => sessionStorage.clear())

  it("ふつうの画面では出さない", async () => {
    openPage()
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(screen.queryByText(PRODUCT_FACTS.demo.shared)).not.toBeInTheDocument()
  })

  it("ページごと読み込んで移るときは、移った先で 1 回だけ出す", async () => {
    showDemoNoticeAfterLoad()
    const first = openPage()
    expect(await screen.findByText("デモユーザーでログインしました")).toBeInTheDocument()
    expect(screen.getByText(PRODUCT_FACTS.demo.shared)).toBeInTheDocument()
    first.unmount()

    expect(sessionStorage).toHaveLength(0)
  })

  it("そのままの画面でも出せる", async () => {
    openPage()
    act(() => showDemoNotice())
    expect(await screen.findByText(PRODUCT_FACTS.demo.shared)).toBeInTheDocument()
  })
})
