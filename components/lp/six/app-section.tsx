import Link from "next/link"
import { LP_APP } from "@/lib/lp-experience"
import { LP_FEATURES, LP_FEATURE_TOUR } from "@/lib/lp-content"
import type { RouteHeadline } from "@/components/lp/lp-route-lab"
import { LpPeople } from "./people"
import { Phrases } from "./title"
import { LpTryApp } from "./try-app"
import s from "./app-section.module.css"

/** 実際のアプリ。登録なしで動かせる画面・使う人ごとのできること・すべての機能の一覧・約1分の動画 */
export function LpAppSection({ headlines }: { headlines: readonly RouteHeadline[] }) {
  return (
    <section id="features" className={s.app}>
      <div className="lp-wrap">
        <div className={s.intro}>
          <h2 className="lp-title"><Phrases parts={LP_APP.title} breakAfter={0} /></h2>
          <p>{LP_APP.lead}</p>
        </div>

        <LpTryApp />
        <LpPeople headlines={headlines} />

        <details className={s.all}>
          <summary><h3>{LP_FEATURES.length}{LP_APP.allTitle}</h3></summary>
          <div>
            {LP_FEATURES.map((feature) => (
              <details key={feature.key} name="lp-feature">
                <summary><b>{feature.title}</b><span>{feature.kicker}</span></summary>
                <p>{feature.description}</p>
                <Link href={feature.route} prefetch={false}>アプリで開く</Link>
              </details>
            ))}
          </div>
        </details>

        <figure id="video" className={s.tour}>
          <video src={LP_FEATURE_TOUR.src} poster="/images/lp/video-poster-v2.jpg" controls playsInline preload="none" aria-label={`PathGuardianの機能ツアー動画(${LP_FEATURE_TOUR.headline})`} />
          <figcaption>{LP_FEATURE_TOUR.headline}</figcaption>
        </figure>
      </div>
    </section>
  )
}
