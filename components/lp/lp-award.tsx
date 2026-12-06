"use client"

import Image from "next/image"
import { Award, ExternalLink } from "lucide-react"
import { LP_AWARD } from "@/lib/lp-content"

/** 受賞のお知らせ(JAPAN AX Player AWARD 2026 LINEスクール特別賞)。ヒーローのすぐ下で信頼の裏付けとして見せる */
export function LpAward() {
  return (
    <section id="award" aria-labelledby="lp-award-heading" className="bg-[#F3EFE4] py-20 md:py-28">
      <div className="mx-auto max-w-5xl px-5 md:px-8">
        <div
          data-reveal
          className="relative -rotate-[0.6deg] rounded-[2rem] border-2 border-[#2B2723] bg-white p-8 shadow-[8px_8px_0_#2B2723] md:p-12"
        >
          <div className="flex flex-col gap-8 md:flex-row md:items-center md:gap-12">
            {/* 賞のメダル(装飾) */}
            <div aria-hidden="true" className="flex shrink-0 justify-center md:block">
              <div className="flex h-28 w-28 rotate-[-6deg] flex-col items-center justify-center rounded-full border-4 border-[#2B2723] bg-[#E8A33D] text-[#2B2723] shadow-[5px_5px_0_rgba(43,39,35,0.35)] md:h-36 md:w-36">
                <Award className="h-9 w-9 md:h-11 md:w-11" strokeWidth={2.4} />
                <span className="font-lp-display mt-1 text-xs font-black tracking-wider md:text-sm">受賞</span>
              </div>
            </div>

            <div className="min-w-0">
              <p className="mb-3 text-sm font-semibold tracking-[0.2em] text-[#C2410C]">{LP_AWARD.eyebrow}</p>
              <h2
                id="lp-award-heading"
                className="font-lp-display text-2xl font-black leading-snug text-[#2B2723] md:text-[2.1rem] md:leading-[1.4]"
              >
                {LP_AWARD.headline.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
              </h2>
              <p className="mt-5 text-sm leading-relaxed text-[#2B2723]/80 md:text-base">{LP_AWARD.body}</p>

              <dl className="mt-6 grid gap-x-6 gap-y-2 text-sm text-[#2B2723]/80 sm:grid-cols-[auto_1fr]">
                <div className="contents">
                  <dt className="font-bold text-[#2B2723]">表彰式</dt>
                  <dd>
                    <time dateTime={LP_AWARD.date}>{LP_AWARD.dateLabel}</time>・{LP_AWARD.venue}
                  </dd>
                </div>
                {LP_AWARD.organizers.map((item) => (
                  <div key={item.label} className="contents">
                    <dt className="font-bold text-[#2B2723]">{item.label}</dt>
                    <dd>{item.value}</dd>
                  </div>
                ))}
              </dl>

              <a
                href={LP_AWARD.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-lp-display mt-6 inline-flex items-center gap-2 rounded-full border-2 border-[#2B2723] bg-[#E8A33D] px-6 py-3 text-sm font-black text-[#2B2723] shadow-[4px_4px_0_#2B2723] transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
              >
                {LP_AWARD.urlLabel}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">(新しいタブで開きます)</span>
              </a>
            </div>
          </div>

          {/* 表彰式の写真(実際の会場の写真) */}
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            {LP_AWARD.photos.map((photo) => (
              <figure key={photo.src} className="overflow-hidden rounded-2xl border-2 border-[#2B2723] bg-[#2B2723]">
                <Image
                  src={photo.src}
                  alt={photo.alt}
                  width={1400}
                  height={933}
                  sizes="(max-width: 768px) 100vw, 448px"
                  className="h-auto w-full"
                />
              </figure>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
