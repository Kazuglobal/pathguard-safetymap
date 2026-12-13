"use client"

import Link from "next/link"
import { LpStreetView } from "./lp-street-view"
import s from "./lp-play.module.css"
import { motion } from "framer-motion"
import { ArrowRight, Award, ChevronDown } from "lucide-react"
import { LP_AWARD, LP_HERO } from "@/lib/lp-content"
import { PhoneFrame } from "@/components/lp/device-frame"

const ease = [0.22, 1, 0.36, 1] as const

export function LpHero() {
  return (
    <section className={s.hero}>
      <div className={s.layout}>
        <div className={s.intro}>
          <p className={s.badge}>
            <span className="h-2 w-2 rounded-full bg-[#2FA36B]" />
            {LP_HERO.eyebrow}
          </p>

          <h1 className="font-lp-display">
            {LP_HERO.headline.map((line) => (
              <span key={line} className="block whitespace-nowrap">
                {line}
              </span>
            ))}
          </h1>

          <p className={s.lead}>{LP_HERO.sub}</p>
        </div>
        <LpStreetView />
        <div className={s.start}>
          <div className={s.links}>
            <Link href={LP_HERO.ctaPrimary.href}>
              {LP_HERO.ctaPrimary.label}
            </Link>
            <a href="#problem">危険をさがす</a>
            <a href={LP_HERO.ctaSecondary.href}>{LP_HERO.ctaSecondary.label}</a>
            <Link href="/landing">
              登録せずにアプリを見る →
            </Link>
          </div>

          <p className={s.fine}>{LP_HERO.note}</p>

          <Link
            href={LP_AWARD.articlePath}
            prefetch={false}
            className={s.award}
          >
            <Award className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {LP_AWARD.awardName} <span className="whitespace-nowrap">{LP_AWARD.prize} 受賞</span>
              <span className="ml-2 inline-block whitespace-nowrap">記事を読む</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        {/* 実アプリのスマホモック */}
        <motion.div
          initial={{ opacity: 0, y: 48, rotate: 8 }}
          animate={{ opacity: 1, y: 0, rotate: 3 }}
          transition={{ duration: 1.1, delay: 0.6, ease }}
          className={s.mock}
        >
          <PhoneFrame
            src="/images/lp/mocks/v3/phone-map.webp"
            alt="PathGuardian の危険マップ画面(実際のアプリのスクリーンショット)"
          />
        </motion.div>
      </div>

      <motion.a
        href="#problem"
        aria-label="次のセクションへ"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 1, delay: 1.4 }}
        className="absolute bottom-6 left-1/2 -translate-x-1/2 text-white/80 transition-colors hover:text-white"
      >
        <motion.span
          animate={{ y: [0, 8, 0] }}
          transition={{ duration: 2, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
          className="block"
        >
          <ChevronDown className="h-6 w-6" />
        </motion.span>
      </motion.a>
    </section>
  )
}
