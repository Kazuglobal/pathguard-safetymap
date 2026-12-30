import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import GlobalbunnyPage, { metadata } from "@/app/globalbunny/page"
import { LP_AWARD } from "@/lib/lp-content"
import { LP_SUPPORT } from "@/lib/lp-support"
import { absoluteUrl } from "@/lib/seo"

describe("Globalbunnyの団体紹介", () => {
  it("運営主体と問い合わせ先がわかり、所在地の公開は市までに限る", () => {
    render(<GlobalbunnyPage />)
    expect(screen.getByRole("heading", { level: 1, name: "Globalbunny" })).toBeInTheDocument()
    const profile = within(screen.getByRole("region", { name: "団体概要" }))
    expect(profile.getByText("任意団体（複数名で運営）")).toBeInTheDocument()
    expect(profile.getByText("大舘和史")).toBeInTheDocument()
    expect(profile.getByText("所在地").nextElementSibling?.textContent).toBe("千葉県柏市")
    expect(profile.getByRole("link", { name: /お問い合わせ/ })).toHaveAttribute("href", "/contact")
    expect(profile.getByRole("link", { name: "Globalbunnyの実績と活動内容の詳細" })).toHaveAttribute(
      "href", "https://globalbunny.info/",
    )
    expect(screen.getByText(/Globalbunnyが運営する/)).toHaveTextContent("PathGuardian")
    expect(screen.getByRole("link", { name: /PathGuardianを詳しく見る/ })).toHaveAttribute("href", "/lp")
    for (const use of LP_SUPPORT.uses) expect(screen.getByText(use.body)).toBeInTheDocument()
  })

  it("活動実績を主催者の公開資料と受賞記事で確認できる", () => {
    render(<GlobalbunnyPage />)
    const history = screen.getByRole("region", { name: "活動実績" })
    const links = within(history).getAllByRole("link").map(link => link.getAttribute("href"))
    expect(links).toEqual(expect.arrayContaining([
      "https://www.kashiwanoha-smartcity.com/info/movie/16/",
      "https://store.tsite.jp/kashiwanoha/event/t-site/29279-0959511005.html",
      "https://www.kashiwanoha-navi.jp/events/event/event-2268/",
      "https://www.udck.jp/reports/wZ1LUzhl",
      "https://globalbunny.info/creative-ai.html",
      "https://globalbunny.info/projects/digital-aquarium.html",
      "https://globalbunny.info/news/bousai-workshop-media.html",
      "https://japanax.jp/memorial",
      LP_AWARD.articlePath,
    ]))
    expect(history).toHaveTextContent(LP_AWARD.prize)
    expect(history).toHaveTextContent("デーリー東北")
    expect(history).toHaveTextContent("東奥日報")
    expect(history).toHaveTextContent("デジタル水族館")
    expect(history).toHaveTextContent("動く絵本")
    expect(history).toHaveTextContent("英語でボードゲーム")
  })

  it("代表の登壇・講師活動を団体の実績と区別し、旧ドメインには誘導しない", () => {
    const { container } = render(<GlobalbunnyPage />)
    const representative = screen.getByRole("complementary", { name: "代表・大舘和史の活動" })
    expect(representative).toHaveTextContent("教育AIサミット2025")
    expect(representative).toHaveTextContent("八戸西高校")
    expect(within(representative).getByRole("link", { name: /新聞記事/ })).toHaveAttribute(
      "href", "https://www.daily-tohoku.news/archives/252104",
    )
    expect(container.innerHTML).not.toContain("globalbunny.jp")
  })

  it("公開URLと構造化データでもサービスと運営団体を区別する", () => {
    expect(metadata.alternates?.canonical).toBe("/globalbunny")
    const { container } = render(<GlobalbunnyPage />)
    const schema = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!)
    expect(schema).toMatchObject({
      "@type": "AboutPage",
      url: absoluteUrl("/globalbunny"),
      mainEntity: {
        "@id": absoluteUrl("/#organization"),
        "@type": "Organization",
        name: "Globalbunny",
        address: "千葉県柏市",
        url: absoluteUrl("/globalbunny"),
      },
    })
  })
})
