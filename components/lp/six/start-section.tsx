import Image from "next/image"
import Link from "next/link"
import { Lupe } from "@/components/brand/lupe"
import { LP_AWARD, LP_HERO, LP_HOW, LP_SIGNUP, LP_TRUST } from "@/lib/lp-content"
import { LP_AWARD_LINK, LP_AWARD_TITLE, LP_CLOSING, LP_FACTS } from "@/lib/lp-experience"
import { Phrases } from "./title"
import s from "./app-section.module.css"

/** 体験のすぐ下に出す、料金・受賞・ほかの入口 */
export function LpFactsStrip() {
  return (
    <aside className={s.strip} aria-label="PathGuardian について">
      <div className="lp-wrap">
        <div className={s.what}>
          <p>{LP_HERO.sub}</p>
          <ul>{LP_FACTS.map((fact) => <li key={fact}>{fact}</li>)}</ul>
        </div>
        <div className={s.go}>
          <Link href={LP_SIGNUP.href} className="lp-btn">{LP_SIGNUP.label}</Link>
          <a href="#try" className="lp-btn lp-btn-light">{LP_CLOSING.tryFirst}</a>
        </div>
        <nav aria-label="ほかの入口">
          <Link href={LP_AWARD.articlePath} prefetch={false}>{LP_AWARD.awardName} {LP_AWARD.prize} 受賞の記事を読む</Link>
          <Link href="/lp/school-route-safety" prefetch={false}>危険箇所の探し方</Link>
          <Link href="/accidents" prefetch={false}>交通事故マップを開く</Link>
          <Link href="/landing" prefetch={false}>登録せずにアプリを見る</Link>
        </nav>
      </div>
    </aside>
  )
}

/** はじめかたと、受賞、安心への配慮 */
export function LpStartSection() {
  return (
    <>
      <section id="how" className={s.how}>
        <div className="lp-wrap">
          <div className={s.howHead}>
            <h2 className="lp-title"><Phrases parts={LP_HOW.headline.split(/(?<=。)/)} /></h2>
            <Lupe size="md" mood="cheer" decorative />
          </div>
          <Image src="/images/lp/six/family-map.webp" width={1200} height={896} alt="夜の食卓で、親子が通学路の地図を見ながら話している" loading="lazy" className={s.table} />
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
      <section id="award" className={s.award}>
        <div className="lp-wrap">
          <Image src={LP_AWARD.photos[0].src} width={1400} height={933} alt={LP_AWARD.photos[0].alt} loading="lazy" />
          <div>
            <h2><Phrases parts={LP_AWARD_TITLE} breakAfter={0} /></h2>
            <p>{LP_AWARD.body}</p>
            <Link href={LP_AWARD.articlePath} prefetch={false}>{LP_AWARD_LINK}</Link>
          </div>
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
