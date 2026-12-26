"use client"

import Image from "next/image"
import Link from "next/link"
import { useState } from "react"
import { trackEvent } from "@/lib/analytics"
import { LP_FEATURES } from "@/lib/lp-content"
import { LP_PEOPLE } from "@/lib/lp-experience"
import type { RouteHeadline } from "@/components/lp/lp-route-lab"
import { Phrases, atCommas } from "./title"
import s from "./people.module.css"

const featureOf = (key: string) => {
  const feature = LP_FEATURES.find((item) => item.key === key)
  if (!feature) throw new Error(`紹介HPの機能がありません: ${key}`)
  return feature
}

/** 使う人ごとに、できることと実際の画面を見せる */
export function LpPeople({ headlines }: { headlines: readonly RouteHeadline[] }) {
  const [key, setKey] = useState<string>(LP_PEOPLE.groups[0].key)
  const group = LP_PEOPLE.groups.find((item) => item.key === key) ?? LP_PEOPLE.groups[0]

  return (
    <div className={s.people}>
      <h2 className="lp-title"><Phrases parts={LP_PEOPLE.title} breakAfter={0} /></h2>
      <div className={s.who} role="group" aria-label="使う人を選ぶ">
        {LP_PEOPLE.groups.map((item) => (
          <button key={item.key} type="button" aria-pressed={item.key === group.key} onClick={() => { trackEvent("lp_people", { who: item.key }); setKey(item.key) }}>
            {item.label}
          </button>
        ))}
      </div>
      <div className={s.panel}>
        <div key={group.key} className={s.screens} data-kind={group.kind}>
          {group.images.map((image) => (
            <div key={image.src}>
              <Image src={image.src} width={group.kind === "phone" ? 780 : 2000} height={group.kind === "phone" ? 1688 : 1250} alt={image.alt} loading="lazy" />
            </div>
          ))}
        </div>
        <div className={s.can} aria-live="polite">
          <h3><Phrases parts={atCommas(group.line)} /></h3>
          <ul>
            {group.features.map((name) => {
              const feature = featureOf(name)
              return <li key={name}><b>{feature.title}</b><span>{feature.tourLine}</span></li>
            })}
          </ul>
          {group.key === "family" && headlines.length > 0 && (
            <div className={s.news}>
              <p>{LP_PEOPLE.newest}</p>
              <ul>
                {headlines.map(({ slug, title, date }) => (
                  <li key={slug}><Link href={`/school-route-news/${slug}`} prefetch={false}><time dateTime={date}>{date.replaceAll("-", ".")}</time>{title}</Link></li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
