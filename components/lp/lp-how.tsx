"use client"

import { Lupe } from "@/components/brand/lupe"
import { LP_HOW } from "@/lib/lp-content"
import { MapPractice } from "./lp-map-practice"
import s from "./lp-play.module.css"

export function LpHow() {
  return (
    <section id="how" className="bg-white py-28 md:py-36">
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <div className="flex items-end justify-between gap-6">
          <div>
            <p data-reveal className="font-lp-display mb-4 text-sm font-black tracking-[0.2em] text-[#C77E1B]">
              {LP_HOW.eyebrow}
            </p>
            <h2 data-reveal className="font-lp-display text-3xl font-black text-[#2B2723] md:text-[2.6rem]">
              {LP_HOW.headline}
            </h2>
          </div>
          {/* 相棒のルペ(きけんハンター・ログインの画面と同じキャラクター。UIUX改装 項目15) */}
          <div data-reveal className="flex shrink-0 items-end gap-2">
            <p className="hidden rounded-2xl border-2 border-[#2B2723] bg-[#FFF3CE] px-4 py-2 text-sm font-bold text-[#2B2723] sm:block">
              いっしょに たんけんしよう！
            </p>
            <Lupe size="md" mood="cheer" />
          </div>
        </div>

        <div className={s.guide}>
        <ol className="grid gap-5">
          {LP_HOW.steps.map((step, index) => (
            <li
              key={step.title}
              className="border-b border-black/10 pb-5"
            >
              <span className="font-lp-display inline-block -rotate-3 rounded-full border-2 border-[#2B2723] bg-[#E8A33D] px-4 py-1 text-lg font-black text-[#2B2723] shadow-[4px_4px_0_rgba(43,39,35,0.85)]">
                {step.label}
              </span>
              <h3 className="mt-4 text-lg font-bold text-[#2B2723]">{step.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-[#2B2723]/75">{step.description}</p>
              {index !== 1 && <a className="mt-3 inline-block font-bold text-[#075e44] underline" href={index === 0 ? "/register" : "#route-news"}>
                {index === 0 ? "登録画面を開く" : "記事を選ぶ"}
              </a>}
            </li>
          ))}
        </ol>
        <div>
          <h3 className="font-lp-display text-xl font-black">学校まで、どの道を通る？</h3>
          <p className="mt-2 text-sm">見本の通学路を切り替えて、近くの報告を見比べてください。</p>
          <MapPractice mode="route" />
        </div>
        </div>
      </div>
    </section>
  )
}
