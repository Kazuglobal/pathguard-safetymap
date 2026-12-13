import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import React from "react"

import { LpFeatures } from "@/components/lp/lp-features"
import { LpHero } from "@/components/lp/lp-hero"
import { LpStreetView } from "@/components/lp/lp-street-view"
import { LpVideo } from "@/components/lp/lp-video"
import { LpFeatureTour } from "@/components/lp/lp-feature-tour"
import { LpProblem } from "@/components/lp/lp-problem"
import { LpRouteLab } from "@/components/lp/lp-route-lab"
import { LpPhotoAi } from "@/components/lp/lp-photo-ai"
import { LpFaq } from "@/components/lp/lp-faq"
import { LpHow } from "@/components/lp/lp-how"
import { LpTrust } from "@/components/lp/lp-trust"
import { LpCtaFooter } from "@/components/lp/lp-cta-footer"
import { LpHeader } from "@/components/lp/lp-header"
import { LpSpotlight } from "@/components/lp/lp-spotlight"
import JapanAxAwardPage from "@/app/lp/japan-ax-award-2026/page"
import { AuthContextProvider } from "@/components/providers/auth-context"
import {
  LP_AWARD,
  LP_FAQ,
  LP_FEATURES,
  LP_FEATURE_TOUR,
  LP_HERO,
  LP_HOW,
  LP_CTA,
  LP_META,
  LP_OPEN_APP,
  LP_PHOTO_AI,
  LP_PROBLEM,
  LP_SIGNUP_SHORT_LABEL,
  LP_SPOTLIGHT,
  LP_TRUST,
  LP_VIDEO,
} from "@/lib/lp-content"
import { PRODUCT_FACTS } from "@/lib/product-facts"

vi.mock("next/image", () => ({
  default: (props: React.ComponentProps<"img"> & { fill?: boolean; priority?: boolean; unoptimized?: boolean }) => {
    const { fill: _fill, priority: _priority, unoptimized: _unoptimized, ...rest } = props
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    return <img {...rest} />
  },
}))

describe("lp-content 整合性", () => {
  it("CTAの遷移先が既存ルートを指す", () => {
    expect(LP_HERO.ctaPrimary.href).toBe("/register")
    expect(LP_CTA.primary.href).toBe("/register")
    expect(LP_CTA.secondary.href).toBe("/login")
  })

  it("機能は11件(動画ツアーの「11の機能」と同じ数)で、AR・もしもの画像・きけんハンター・安全クイズを含む(項目2)", () => {
    expect(LP_FEATURES).toHaveLength(11)
    expect(LP_FEATURE_TOUR.caption).toContain("11の機能")
    expect(LP_FEATURES.map((feature) => feature.title)).toEqual(
      expect.arrayContaining([
        "ARで通学路を見る",
        "「もしも」の画像",
        "事故多発地点",
        "きけんハンター(写真で危険さがし)",
        "安全クイズ",
      ]),
    )
    for (const feature of LP_FEATURES) {
      expect(feature.title.length).toBeGreaterThan(0)
      expect(feature.description.length).toBeGreaterThan(0)
    }
  })

  it("登録・料金・審査の書き方が、実際の登録画面と審査に合っている(項目2)", () => {
    const allText = JSON.stringify({ LP_FAQ, LP_HOW, LP_TRUST, LP_HERO, LP_CTA })
    // 以前の、実態と合わない約束
    expect(allText).not.toContain("メールアドレスだけで登録完了")
    expect(allText).not.toContain("基本機能")
    expect(allText).not.toContain("二重審査")
    expect(allText).not.toMatch(/[A-Za-z0-9぀-ヿ一-鿿]\?/)
    expect(allText).toContain(PRODUCT_FACTS.pricing)
    expect(allText).toContain(PRODUCT_FACTS.moderation.adult)
  })

  it("実際の画面と合わない言い方をしない(2026-11 の見直し)", () => {
    const allText = JSON.stringify({ LP_FEATURES, LP_PHOTO_AI, LP_PROBLEM, LP_META, LP_HERO })
    // 毎日の選定はしていない(手で更新している)
    expect(allText).not.toContain("編集部が毎日")
    // きけんハンターはスコアを主役にしない。色分けと安全スコアは、リンクしていない旧画面の説明だった
    expect(allText).not.toContain("安全スコア")
    expect(allText).not.toContain("色分け")
    // アラートは地図ではなく、安全ニュースの地域一覧で見る
    const alerts = LP_FEATURES.find((feature) => feature.key === "alerts")
    expect(alerts?.description).not.toContain("地図")
    expect(alerts?.route).toBe("/school-route-news")
  })

  it("メタ情報とアセットパスが/publicの規約に従う", () => {
    expect(LP_META.ogImage).toMatch(/^\/images\/lp\//)
    expect(LP_VIDEO.src).toMatch(/^\/videos\/lp\//)
    expect(LP_VIDEO.poster).toMatch(/^\/images\/lp\//)
  })
})

describe("LPセクションのレンダリング", () => {
  it("LpFeatures がすべての機能を表示する", () => {
    render(<LpFeatures />)
    for (const feature of LP_FEATURES) {
      expect(screen.getByText(feature.title)).toBeInTheDocument()
    }
  })

  it("車は自動で動き、同じ交差点の全景と横断歩道に切り替えられる", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined)
    vi.stubGlobal("IntersectionObserver", undefined)
    try {
      const { container } = render(<LpStreetView />)
      const clip = container.querySelector("video")!
      expect(clip.src).toContain("/videos/lp/school-road.mp4")
      expect(clip.loop && clip.playsInline && clip.muted).toBe(true)
      expect(play).toHaveBeenCalledOnce()
      expect(screen.queryByRole("slider")).toBeNull()
      fireEvent.click(screen.getByRole("button", { name: "横断歩道" }))
      expect(clip.currentTime).toBe(7.4)
      fireEvent.click(screen.getByRole("button", { name: "交差点の全景" }))
      expect(clip.currentTime).toBe(0)
    } finally {
      vi.unstubAllGlobals()
      play.mockRestore()
    }
  })

  it("映像が読み込めなくても静止画で切り替えられ、スマホの実画面を残す", () => {
    const { container } = render(<LpHero />)
    const clip = container.querySelector("video")!
    fireEvent.error(clip)
    fireEvent.click(screen.getByRole("button", { name: "横断歩道" }))
    expect(clip.poster).toContain("corner-before.webp")
    expect(screen.getByAltText(/危険マップ画面/)).toHaveAttribute("src", "/images/lp/mocks/v3/phone-map.webp")
    expect(screen.queryByRole("button", { name: "映像を再生" })).toBeNull()
  })

  it("見本の報告は場所と内容を選んで確認でき、場所を変えると元の下書きを閉じる", () => {
    render(<LpFeatures />)
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
    click("ヒヤリハット報告")
    expect(screen.getByRole("button", { name: "報告を確認" })).toBeDisabled()
    click("公園前")
    click("車が多い")
    click("報告を確認")
    expect(screen.getByRole("status")).toHaveTextContent("公園前で「車が多い」")
    click("学校前")
    expect(screen.queryByRole("status")).toBeNull()
    click("事故多発地点")
    click("子どもが関わる事故")
    expect(screen.getByRole("button", { name: "公園前、3件" })).toBeVisible()
    click("危険箇所レポート(PDF)")
    click("学校向け・写真なし")
    expect(screen.queryByAltText("角の塀の写真")).toBeNull()
  })

  it("記事と通学路を切り替えると、家族で話す内容と地図上の報告が変わる", () => {
    render(<LpFeatures headlines={[
      { slug: "a", title: "一つ目", date: "2026-12-01", advice: "話題A" },
      { slug: "b", title: "二つ目", date: "2026-12-02", advice: "話題B" },
    ]} />)
    fireEvent.click(screen.getByRole("button", { name: "通学路の安全ニュース" }))
    fireEvent.click(screen.getByRole("button", { name: "記事 2" }))
    expect(screen.getByText("話題B")).toBeVisible()
    render(<LpHow />)
    expect(screen.queryByRole("button", { name: "公園前" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "公園の前を通る" }))
    expect(screen.getByRole("button", { name: "公園前" })).toHaveAttribute("aria-pressed", "true")
  })

  it("接近通知の見本はアプリと同じく15km/hを超えると停止する", () => {
    render(<LpTrust />)
    const speed = screen.getByRole("slider", { name: /移動速度の見本/ })
    fireEvent.change(speed, { target: { value: "15" } })
    expect(screen.getByText("接近通知は有効")).toBeVisible()
    fireEvent.change(speed, { target: { value: "16" } })
    expect(screen.getByText("接近通知を停止")).toBeVisible()
  })

  it("LpFaq が全設問を表示し、最初の2問(料金・インストール)は開いておく(項目13)", () => {
    render(<LpFaq />)
    for (const item of LP_FAQ) {
      expect(screen.getByText(item.q)).toBeInTheDocument()
    }
    const triggers = screen.getAllByRole("button")
    expect(triggers[0]).toHaveTextContent("利用料金はかかりますか？")
    expect(triggers[0]).toHaveAttribute("aria-expanded", "true")
    expect(triggers[1]).toHaveAttribute("aria-expanded", "true")
    expect(triggers[2]).toHaveAttribute("aria-expanded", "false")
    expect(screen.getByText(LP_FAQ[0].a)).toBeVisible()
  })

  it("LpHow は準備2つ(登録・通学路)と、続ける習慣(毎朝3分)を出し、ルペがいる(項目13・15)", () => {
    render(<LpHow />)
    expect(screen.getByText("無料で登録")).toBeInTheDocument()
    expect(screen.getByText("通学路を登録")).toBeInTheDocument()
    expect(screen.getByText("3分の安全チェック")).toBeInTheDocument()
    expect(screen.getAllByText(/^準備 [12]$/)).toHaveLength(2)
    expect(screen.getByText("毎朝")).toBeInTheDocument()
    expect(screen.getByTestId("lupe")).toBeInTheDocument()
  })

  it("受賞記事ページに本文・表彰式の詳細・写真を表示する", () => {
    render(<JapanAxAwardPage />)
    expect(screen.getByRole("heading", { level: 1, name: /JAPAN AX Player AWARD 2026.*LINEスクール特別賞/ })).toBeInTheDocument()
    expect(screen.getByText(LP_AWARD.body)).toBeVisible()
    expect(screen.getByRole("link", { name: "PathGuardianの紹介ページに戻る" })).toHaveAttribute("href", "/lp")
    expect(screen.getByText(LP_AWARD.dateLabel)).toHaveAttribute("datetime", "2026-11-29")
    expect(screen.getByText(/港区立産業振興センター/)).toBeInTheDocument()
    expect(screen.getByText("一般社団法人 日本DX地域創生応援団")).toBeInTheDocument()
    expect(screen.getByText("総務省・デジタル庁")).toBeInTheDocument()
    for (const photo of LP_AWARD.photos) expect(screen.getByAltText(photo.alt)).toHaveAttribute("src", photo.src)
    const link = screen.getByRole("link", { name: /JAPAN AX 公式サイト/ })
    expect(link).toHaveAttribute("href", "https://japanax.jp/")
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"))
  })

  it("LpTrust が安心への配慮4項目を表示する(ARの速さによるお知らせの停止を含む。UIUX改装 項目45)", () => {
    render(<LpTrust />)
    expect(screen.getByText("AIと運営スタッフの確認")).toBeInTheDocument()
    expect(screen.getByText("写真はスマホの中でぼかす")).toBeInTheDocument()
    expect(screen.getByText("すべての機能が無料")).toBeInTheDocument()
    // 見出しで「歩きながら見続けさせない」とは言わない(止めるのは時速15kmより速いときの接近のお知らせだけ)
    expect(screen.getByText("速く動いているときは知らせない")).toBeInTheDocument()
    expect(screen.queryByText(/見続けさせない/)).not.toBeInTheDocument()
    expect(screen.getByText(/速く移動しているとき/)).toBeInTheDocument()
  })

  it("LpHeader はログイン済みなら「アプリを開く」、まだなら「ログイン」「無料ではじめる」、確かめている間はどちらも出さない(項目54)", () => {
    const view = (status: "loading" | "authenticated" | "unauthenticated") =>
      render(
        <AuthContextProvider value={{ status, user: null, displayName: null, isLoggingOut: false, logout: vi.fn(), refreshProfile: vi.fn() }}>
          <LpHeader />
        </AuthContextProvider>,
      )

    const signedIn = view("authenticated")
    expect(screen.getByRole("link", { name: "アプリを開く" })).toHaveAttribute("href", "/landing")
    expect(screen.queryByRole("link", { name: "ログイン" })).not.toBeInTheDocument()
    signedIn.unmount()

    const loading = view("loading")
    expect(screen.queryByRole("link", { name: "ログイン" })).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "アプリを開く" })).not.toBeInTheDocument()
    expect(screen.getByTestId("lp-header-actions-loading")).toBeInTheDocument()
    loading.unmount()

    view("unauthenticated")
    expect(screen.getByRole("link", { name: "ログイン" })).toHaveAttribute("href", "/login")
    // 幅で表示を切り替える2つの文字は CSS(display:none)で片方だけ見える。jsdom は CSS を当てないので名前に両方が入る
    const signup = screen.getByRole("link", { name: /無料ではじめる/ })
    expect(signup).toHaveAttribute("href", "/register")
    // スマホの幅で「ログ/イン」「無料ではじめ/る」と折れないように、どちらも折り返さない
    expect(screen.getByRole("link", { name: "ログイン" })).toHaveClass("whitespace-nowrap", "shrink-0")
    expect(signup).toHaveClass("whitespace-nowrap", "shrink-0")
    // 360px 未満では短い表示に切り替える
    expect(signup).toHaveTextContent(LP_SIGNUP_SHORT_LABEL)
    expect(screen.getByTestId("brand-logo")).toHaveTextContent("PathGuardian")
  })

  it("LpHero が見出し・CTA・注記を表示し/registerへ誘導する", () => {
    render(<LpHero />)
    for (const line of LP_HERO.headline) {
      expect(screen.getByText(line)).toBeVisible()
    }
    expect(screen.getByText(LP_HERO.sub)).toBeVisible()
    expect(screen.getByRole("link", { name: LP_HERO.ctaPrimary.label })).toHaveAttribute("href", "/register")
    expect(screen.getByRole("link", { name: /登録せずにアプリを見る/ })).toHaveAttribute("href", "/landing")
    expect(screen.getByText(LP_HERO.note)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: /LINEスクール特別賞 受賞.*記事を読む/ })).toHaveAttribute("href", "/lp/japan-ax-award-2026")
  })

  it("LpVideo が動画・ポスター・日本語字幕トラックを配線し、IntersectionObserverを解放する", () => {
    const disconnect = vi.fn()
    const observe = vi.fn()
    class MockIntersectionObserver {
      observe = observe
      disconnect = disconnect
      unobserve = vi.fn()
    }
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver)
    try {
      const { container, unmount } = render(<LpVideo />)
      const video = container.querySelector("video")
      expect(video).not.toBeNull()
      expect(video).toHaveAttribute("src", LP_VIDEO.src)
      expect(video).toHaveAttribute("poster", LP_VIDEO.poster)
      expect(video).toHaveAttribute("preload", "none")
      const track = container.querySelector('track[kind="captions"]')
      expect(track).toHaveAttribute("src", "/videos/lp/pathguardian-intro.ja.vtt")
      expect(observe).toHaveBeenCalledTimes(1)
      unmount()
      expect(disconnect).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("LpProblem が課題カード3枚を表示する", () => {
    render(<LpProblem />)
    expect(screen.getByText("見えない")).toBeInTheDocument()
    expect(screen.getByText("聞けない")).toBeInTheDocument()
    expect(screen.getByText("間に合わない")).toBeInTheDocument()
  })

  it("動画を読み込めなくても、答えと車が出る前の景色を往復できる", () => {
    const { container } = render(<LpProblem />)
    fireEvent.error(container.querySelector("video")!)
    fireEvent.click(screen.getByRole("button", { name: "答えを見る" }))
    expect(screen.getByAltText(/赤い車/)).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "車が出る前を見る" }))
    expect(screen.queryByAltText(/赤い車/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "答えを見る" }))
    expect(screen.getByAltText(/赤い車/)).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "もう一度さがす" }))
    expect(screen.getByRole("button", { name: /車が曲がってくる方向を選ぶ/ })).toBeVisible()
  })

  it("体験のリンク先で地図と景色を別々に切り替え、ニュースに進める", () => {
    render(<><LpProblem /><LpRouteLab headlines={[{ slug: "sample", date: "2026-12-01", title: "見本記事" }]} /></>)
    const href = screen.getByRole("link", { name: /見本の地図で/ }).getAttribute("href")!
    expect(document.querySelector(href)).toHaveAccessibleName(/地図で見る/)
    const reports = screen.getByRole("button", { name: "地域の報告" })
    fireEvent.click(reports)
    expect(screen.getByText(/オレンジのピン/)).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "浸水" }))
    const slider = screen.getByRole("slider", { name: /水の深さ/ })
    fireEvent.change(slider, { target: { value: "90" } })
    expect(slider).toHaveAttribute("aria-valuetext", "90センチメートル")
    fireEvent.click(screen.getByRole("button", { name: "地震" }))
    expect(screen.queryByRole("slider")).toBeNull()
    expect(screen.getByAltText(/地震の通学路/)).toHaveAttribute("src", "/images/lp/street/quake.webp")
    expect(reports).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("link", { name: /見本記事/ })).toHaveAttribute("href", "/school-route-news/sample")
  })

  it("LpFeatureTour が機能ツアー動画を配線する", () => {
    class MockIntersectionObserver {
      observe = vi.fn()
      disconnect = vi.fn()
      unobserve = vi.fn()
    }
    vi.stubGlobal("IntersectionObserver", MockIntersectionObserver)
    try {
      const { container } = render(<LpFeatureTour />)
      const video = container.querySelector("video")
      expect(video).toHaveAttribute("src", LP_FEATURE_TOUR.src)
      expect(video).toHaveAttribute("preload", "none")
      expect(LP_FEATURE_TOUR.src).toBe("/videos/lp/pathguardian-features-v3.mp4")
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("LpSpotlight が新しい機能(事故多発地点・AR・もしもの画像)を実際の画面と説明つきで出す", () => {
    render(<LpSpotlight />)
    expect(LP_SPOTLIGHT.items.map((item) => item.feature.key)).toEqual(["heatmap", "ar", "what-if"])
    for (const item of LP_SPOTLIGHT.items) {
      expect(screen.getByText(item.feature.title)).toBeInTheDocument()
      expect(screen.getByText(item.feature.description)).toBeInTheDocument()
      for (const src of item.images) expect(src.startsWith("/images/lp/mocks/v3/")).toBe(true)
      expect(item.sticker.startsWith("/lottie/lp/") && item.sticker.endsWith(".json")).toBe(true)
    }
    expect(screen.getByAltText(LP_SPOTLIGHT.items[0].alt)).toBeInTheDocument()
  })

  it("LpPhotoAi(目玉機能)が見出し・実画面モック・3ポイントを表示する", () => {
    render(<LpPhotoAi />)
    expect(screen.getByText("写真をとるだけ。")).toBeInTheDocument()
    expect(screen.getByText(LP_PHOTO_AI.headline[1])).toBeInTheDocument()
    const img = screen.getByAltText(LP_PHOTO_AI.imageAlt)
    expect(img).toHaveAttribute("src", LP_PHOTO_AI.image)
    for (const point of LP_PHOTO_AI.points) {
      expect(screen.getByText(point)).toBeInTheDocument()
    }
  })

  it("LpCtaFooter に登録導線と規約リンク・公式 Instagram・運営者の表記がある(項目4・13・41)", () => {
    render(<LpCtaFooter />)
    const registerLink = screen.getByRole("link", { name: LP_CTA.primary.label })
    expect(registerLink).toHaveAttribute("href", "/register")
    expect(screen.getByRole("link", { name: "利用規約" })).toHaveAttribute("href", "/terms")
    expect(screen.getByRole("link", { name: "プライバシーポリシー" })).toHaveAttribute("href", "/privacy")
    expect(screen.getByRole("link", { name: "お問い合わせ" })).toHaveAttribute("href", "/contact")
    // 「アプリを開く」はヘッダーと同じ文言・同じ行き先
    expect(screen.getByRole("link", { name: LP_OPEN_APP.label })).toHaveAttribute("href", LP_OPEN_APP.href)
    const instagram = screen.getByRole("link", { name: /公式Instagram @kiken_hunter_jp/ })
    expect(instagram).toHaveAttribute("href", "https://www.instagram.com/kiken_hunter_jp/")
    expect(instagram).toHaveAttribute("rel", "noopener noreferrer")
    // 運営はサービス名で出し、押すと運営者の詳細(代表者)へ進む。代表者の名前はフッターに直接書かない
    const operator = screen.getByRole("link", { name: "運営: PathGuardian" })
    expect(operator).toHaveAttribute("href", "/privacy#operator")
    expect(screen.queryByText(/大舘和史/)).not.toBeInTheDocument()
  })
})
