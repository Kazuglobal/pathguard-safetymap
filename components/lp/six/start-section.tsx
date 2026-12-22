import Link from "next/link"
import { Lupe } from "@/components/brand/lupe"
import { LP_AWARD, LP_HERO, LP_HOW, LP_SIGNUP, LP_TRUST } from "@/lib/lp-content"
import s from "./app-section.module.css"

/** 体験のすぐ下に出す、料金・受賞・ほかの入口 */
export function LpFactsStrip() {
  return (
    <aside className={s.strip} aria-label="PathGuardian について">
      <div className="lp-wrap">
        <p>{LP_HERO.sub}</p>
        <p>{LP_HERO.note}</p>
        <nav aria-label="ほかの入口">
          <Link href={LP_AWARD.articlePath} prefetch={false}>{LP_AWARD.awardName} {LP_AWARD.prize} 受賞の記事を読む</Link>
          <Link href="/lp/school-route-safety" prefetch={false}>危険箇所の探し方</Link>
          <Link href="/landing" prefetch={false}>登録せずにアプリを見る</Link>
        </nav>
      </div>
    </aside>
  )
}

/** はじめかたと、安心への配慮 */
export function LpStartSection() {
  return (
    <>
      <section id="how" className={s.how}>
        <div className="lp-wrap">
          <div className={s.howHead}>
            <h2 className="lp-title">{LP_HOW.headline}</h2>
            <Lupe size="md" mood="cheer" decorative />
          </div>
          <ol>
            {LP_HOW.steps.map((step) => (
              <li key={step.title}>
                <span>{step.label}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </li>
            ))}
          </ol>
          <Link href={LP_SIGNUP.href} className="lp-btn">{LP_SIGNUP.label}</Link>
        </div>
      </section>
      <section className={s.trust}>
        <div className="lp-wrap">
          <h2 className="lp-title">{LP_TRUST.headline}</h2>
          <dl>
            {LP_TRUST.items.map((item) => (
              <div key={item.title}><dt>{item.title}</dt><dd>{item.description}</dd></div>
            ))}
          </dl>
        </div>
      </section>
    </>
  )
}
