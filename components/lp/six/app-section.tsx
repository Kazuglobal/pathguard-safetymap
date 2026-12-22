import Image from "next/image"
import Link from "next/link"
import { LP_APP } from "@/lib/lp-experience"
import { LP_FEATURES, LP_FEATURE_TOUR } from "@/lib/lp-content"
import type { RouteHeadline } from "@/components/lp/lp-route-lab"
import { Phrases, atCommas } from "./title"
import s from "./app-section.module.css"

const describe = (key: string): string => {
  const feature = LP_FEATURES.find((item) => item.key === key)
  if (!feature) throw new Error(`紹介HPの機能がありません: ${key}`)
  return feature.description
}

/** 実際のアプリの画面。大きく見せる3つと、すべての機能の一覧、約1分の動画 */
export function LpAppSection({ headlines }: { headlines: readonly RouteHeadline[] }) {
  const [map, hunter, news] = LP_APP.highlights
  return (
    <section id="features" className={s.app}>
      <div className="lp-wrap">
        <h2 className="lp-title"><Phrases parts={LP_APP.title} breakAfter={0} /></h2>

        <article className={s.wide}>
          <div className={s.browser}><Image src={map.image} width={1440} height={900} alt={map.alt} loading="lazy" /></div>
          <div><h3><Phrases parts={atCommas(map.title)} /></h3><p>{describe(map.key)}</p></div>
        </article>

        <div className={s.pair}>
          <article>
            <Image src={hunter.image} width={780} height={1688} alt={hunter.alt} loading="lazy" className={s.phone} />
            <div>
              <h3><Phrases parts={atCommas(hunter.title)} /></h3>
              <p>{describe(hunter.key)}</p>
              <Link href="/safety-quest/adventure" prefetch={false}>登録せずに、見本の道で遊ぶ</Link>
            </div>
          </article>
          <article>
            <Image src={news.image} width={780} height={1688} alt={news.alt} loading="lazy" className={s.phone} />
            <div>
              <h3>{news.title}</h3>
              <p>{describe(news.key)}</p>
              {headlines.length > 0 && (
                <ul className={s.news} aria-label="新しい記事">
                  {headlines.map(({ slug, title, date }) => (
                    <li key={slug}><Link href={`/school-route-news/${slug}`} prefetch={false}><time dateTime={date}>{date.replaceAll("-", ".")}</time>{title}</Link></li>
                  ))}
                </ul>
              )}
            </div>
          </article>
        </div>

        <div className={s.all}>
          <h3>{LP_FEATURES.length}{LP_APP.allTitle}</h3>
          <div>
            {LP_FEATURES.map((feature) => (
              <details key={feature.key} name="lp-feature">
                <summary><b>{feature.title}</b><span>{feature.kicker}</span></summary>
                <p>{feature.description}</p>
                <Link href={feature.route} prefetch={false}>アプリで開く</Link>
              </details>
            ))}
          </div>
        </div>

        <figure id="video" className={s.tour}>
          <video src={LP_FEATURE_TOUR.src} poster="/images/lp/video-poster-v2.jpg" controls playsInline preload="none" aria-label={`PathGuardianの機能ツアー動画(${LP_FEATURE_TOUR.headline})`} />
          <figcaption>{LP_FEATURE_TOUR.headline}</figcaption>
        </figure>
      </div>
    </section>
  )
}
