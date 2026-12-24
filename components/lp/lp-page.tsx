import { LpHeader } from "@/components/lp/lp-header"
import { LpFaq } from "@/components/lp/lp-faq"
import { LpCtaFooter } from "@/components/lp/lp-cta-footer"
import type { RouteHeadline } from "@/components/lp/lp-route-lab"
import { LpAppSection } from "@/components/lp/six/app-section"
import { LpArLens } from "@/components/lp/six/ar-lens"
import { LpDaylight } from "@/components/lp/six/daylight"
import { LpDisasterCompare } from "@/components/lp/six/disaster-compare"
import { LpEyeLevel } from "@/components/lp/six/eye-level"
import { lpMincho } from "@/components/lp/six/font"
import { LpFieldOfView } from "@/components/lp/six/field-of-view"
import { LpHomeProvider } from "@/components/lp/six/home"
import { LpKidEyes } from "@/components/lp/six/kid-eyes"
import { LpPromiseCard } from "@/components/lp/six/promise-card"
import { LpFactsStrip, LpStartSection } from "@/components/lp/six/start-section"
import { LpTown } from "@/components/lp/six/town"

/**
 * 紹介HP「6歳の目で見る通学路」。1本の道で、しゃがむ → うちの子の高さ → 見える広さ → うちの町の時間 → 帰り道 → もしも → かざす と進み、
 * 本物のアプリをその場で動かしてもらい、選んだ学年と町を約束カードにして終わる。
 */
export function LpPage({ headlines }: { headlines: RouteHeadline[] }) {
  return (
    <div className={`lp-six ${lpMincho.variable}`}>
      <LpHomeProvider>
      <LpHeader />
      <div>
        <LpEyeLevel />
        <LpFactsStrip />
        <LpKidEyes />
        <LpFieldOfView />
        <LpTown />
        <LpDaylight />
        <LpDisasterCompare />
        <LpArLens />
        <LpAppSection headlines={headlines} />
        <LpStartSection />
        <LpFaq />
        <LpPromiseCard />
      </div>
      <LpCtaFooter />
      </LpHomeProvider>
    </div>
  )
}
