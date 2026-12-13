"use client"

import { motion } from "framer-motion"
import { useState, type MouseEvent } from "react"
import Image from "next/image"
import Link from "next/link"
import { Sparkles } from "lucide-react"
import { movie, stages, adventurePath } from "@/lib/hunter/adventure/stages"
import { contains } from "@/lib/hunter/adventure/progress"
import s from "./lp-play.module.css"
import { LP_PHOTO_AI } from "@/lib/lp-content"
import { PhoneFrame } from "@/components/lp/device-frame"

export function HunterTry() {
  const stage = stages[1]
  const [step, setStep] = useState<"find" | "hint" | "answer">("find")
  const answered = step === "answer"
  function tap(event: MouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const hit = contains(stage, 100 * (event.clientX - rect.left) / rect.width, 100 * (event.clientY - rect.top) / rect.height)
    setStep(answered ? "find" : hit || !event.detail ? "answer" : "hint")
  }
  return (
    <div className={s.play}>
      <button type="button" onClick={tap} className={s.picture} aria-label={answered ? "元の景色に戻す" : stage.find}>
        <Image src={movie(stage.id, answered ? "above" : "stop")} width={1024} height={640} unoptimized
          alt={answered ? "車の向こうに自転車が見える" : "住宅街の左側に黄色い車が止まっている"} />
      </button>
      <p aria-live="polite">{answered ? stage.review : step === "hint" ? stage.hint : stage.find}</p>
      <div className={s.tools}>
        <button type="button" onClick={() => setStep(answered ? "find" : "answer")}>
          {answered ? "もう一度さがす" : "上から答えを見る"}
        </button>
        <Link href={adventurePath} prefetch={false}>ほかの道でも遊ぶ →</Link>
      </div>
    </div>
  )
}

export function LpPhotoAi() {
  return (
    <section id="photo-ai" className="scroll-mt-20 overflow-hidden bg-[#F3EFE4] py-16 md:py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 md:grid-cols-2 md:px-8">
        <div>
          <p
            data-reveal
            className="font-lp-display mb-6 inline-flex -rotate-2 items-center gap-2 rounded-full border-2 border-[#2B2723] bg-[#E96D4F] px-5 py-2 text-sm font-black tracking-wider text-white shadow-[4px_4px_0_rgba(43,39,35,0.85)]"
          >
            <Sparkles className="h-4 w-4" />
            {LP_PHOTO_AI.eyebrow}
          </p>
          <h2
            data-reveal
            className="font-lp-display text-3xl font-black leading-snug text-[#2B2723] md:text-[2.8rem] md:leading-[1.3]"
          >
            {LP_PHOTO_AI.headline.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </h2>
          <p data-reveal className="mt-6 max-w-lg text-base leading-loose text-[#2B2723]/70">
            {LP_PHOTO_AI.body}
          </p>
          <HunterTry />
          <details className="mt-4 text-sm leading-7">
            <summary className="cursor-pointer font-bold">きけんハンターの遊び方</summary>
            <ul className="ml-4 list-disc">{LP_PHOTO_AI.points.map(point => <li key={point}>{point}</li>)}</ul>
          </details>
        </div>

        <motion.div
          data-reveal
          whileHover={{ rotate: 0 }}
          transition={{ type: "spring", stiffness: 200, damping: 18 }}
          className="mx-auto w-[280px] rotate-2 md:w-[320px]"
        >
          <PhoneFrame
            src={LP_PHOTO_AI.image}
            alt={LP_PHOTO_AI.imageAlt}
          />
        </motion.div>
      </div>
    </section>
  )
}
