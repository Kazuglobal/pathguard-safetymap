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
import { LpFactsStrip, LpStartSection } from "@/components/lp/six/start-section"

/** 紹介HP「6歳の目で見る通学路」。1本の道で、しゃがむ → 見え方 → 帰り道 → もしも → かざす → 実際のアプリ と進む */
export function LpPage({ headlines }: { headlines: RouteHeadline[] }) {
  return (
    <div className={`lp-six ${lpMincho.variable}`}>
      <LpHeader />
      <div>
        <LpEyeLevel />
        <LpFactsStrip />
        <LpFieldOfView />
        <LpDaylight />
        <LpDisasterCompare />
        <LpArLens />
        <LpAppSection headlines={headlines} />
        <LpStartSection />
        <LpFaq />
      </div>
      <LpCtaFooter />
    </div>
  )
}
