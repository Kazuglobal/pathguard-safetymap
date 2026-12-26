import { ChevronDown } from "lucide-react"
import { LP_FAQ, LP_FAQ_OPEN_COUNT } from "@/lib/lp-content"

/** 閉じた回答も初回 HTML に含め、スクリプトの読み込み前から開けるようにする。 */
export function LpFaq() {
  return (
    <section id="faq" className="pb-16 md:pb-32">
      <div className="lp-wrap grid gap-x-16 gap-y-5 md:grid-cols-[1fr_1.9fr]">
        <h2 className="lp-title">よくあるご質問</h2>

        <div>
          {LP_FAQ.map((item, index) => (
            <details key={item.q} open={index < LP_FAQ_OPEN_COUNT} className="group border-b border-[#d9dedb] first:border-t">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-4 text-left text-[17px] font-bold leading-relaxed text-[#1b2420] [&::-webkit-details-marker]:hidden">
                {item.q}
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <p className="pb-5 text-base leading-[1.8] text-[#56615b]">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
