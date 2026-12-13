"use client"

import { LpCrossing } from "./lp-crossing"
import styles from "./lp-street.module.css"
import { LP_PROBLEM } from "@/lib/lp-content"

export function LpProblem() {
  return (
    <section id="problem" className={styles.paper}>
      <div className={styles.spread}>
        <LpCrossing />
        <div className={styles.story}>
          <p className={styles.kicker}>{LP_PROBLEM.eyebrow}</p>
          <h2>{LP_PROBLEM.headline.map(line => <span key={line} className="block">{line}</span>)}</h2>
          {LP_PROBLEM.cards.map(card => (
            <article key={card.tag}>
              <span>{card.tag}</span>
              <div>
                <h3>{card.title}</h3>
                <p>{card.body}</p>
              </div>
            </article>
          ))}
          <p>{LP_PROBLEM.outro}</p>
          <a className={styles.inline} href="#route-lab">見本の地図で機能を試す</a>
        </div>
      </div>
    </section>
  )
}
