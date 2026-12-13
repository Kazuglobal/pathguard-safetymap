"use client"

import { ShieldCheck, EyeOff, Footprints, HeartHandshake } from "lucide-react"
import { LP_TRUST } from "@/lib/lp-content"
import { useState } from "react"
import { AR_SPEED_SUPPRESS_THRESHOLD_KMH } from "@/lib/ar-safety"
import s from "./lp-play.module.css"

const TRUST_ICONS = [ShieldCheck, EyeOff, Footprints, HeartHandshake]

export function LpTrust() {
  const [blur, setBlur] = useState(false)
  const [speed, setSpeed] = useState(4)
  const isMovingTooFast = speed > AR_SPEED_SUPPRESS_THRESHOLD_KMH
  return (
    <section className="bg-[#26221E] py-28 md:py-36">
      <div className="mx-auto max-w-6xl px-5 md:px-8">
        <p data-reveal className="mb-4 text-sm font-semibold tracking-[0.2em] text-[#E8A33D]">
          {LP_TRUST.eyebrow}
        </p>
        <h2
          data-reveal
          className="font-lp-display max-w-2xl whitespace-pre-line text-3xl font-black leading-snug text-white md:text-[2.6rem] md:leading-[1.35]"
        >
          {LP_TRUST.headline}
        </h2>

        <div data-reveal-group className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {LP_TRUST.items.map((item, index) => {
            const Icon = TRUST_ICONS[index] ?? ShieldCheck
            return (
              <div
                key={item.title}
                className={`${index % 2 === 0 ? "-rotate-1" : "rotate-1"} rounded-[1.6rem] border-2 border-white/20 bg-white/[0.05] p-8 shadow-[7px_7px_0_rgba(0,0,0,0.35)] backdrop-blur`}
              >
                <div className="flex h-12 w-12 -rotate-3 items-center justify-center rounded-2xl border-2 border-[#2FA36B] bg-[#2FA36B]/20">
                  <Icon className="h-6 w-6 text-[#4ADE80]" />
                </div>
                <h3 className="font-lp-display mt-5 text-lg font-black text-white">{item.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-white/70">{item.description}</p>
                {index === 0 && <details className="mt-5 text-sm">
                  <summary className="cursor-pointer text-[#ffda83]">写真つき報告の流れ</summary>
                  <p className="mt-3">投稿 → AIの確認 → スタッフの確認 → 承認されたら公開</p>
                </details>}
                {index === 1 && <button type="button" className={s.plate} aria-pressed={blur} onClick={() => setBlur(!blur)}>
                  <span aria-hidden="true">12 - 34</span>{blur ? "見本を元に戻す" : "見本のナンバーをぼかす"}
                </button>}
                {index === 2 && <div className="mt-5 text-sm">
                  <label>移動速度の見本　{speed} km/h
                    <input type="range" min="0" max="30" value={speed} onChange={e => setSpeed(e.target.valueAsNumber)}
                      className="block h-11 w-full accent-[#ffda83]" />
                  </label>
                  <p aria-live="polite" className="text-[#ffda83]">{isMovingTooFast ? "接近通知を停止" : "接近通知は有効"}</p>
                </div>}
                {index === 3 && <a href="#faq" className="mt-5 block text-sm text-[#ffda83] underline">料金・登録の質問を見る</a>}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
