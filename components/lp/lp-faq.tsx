"use client"

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { LP_FAQ, LP_FAQ_OPEN_COUNT } from "@/lib/lp-content"

const itemValue = (index: number) => `faq-${index}`

/** 最初の2問(料金・インストール)は開いた状態で出す(UIUX改装 項目13) */
const OPEN_BY_DEFAULT = LP_FAQ.slice(0, LP_FAQ_OPEN_COUNT).map((_, index) => itemValue(index))

export function LpFaq() {
  return (
    <section id="faq" className="pb-16 md:pb-32">
      <div className="lp-wrap grid gap-x-16 gap-y-5 md:grid-cols-[1fr_1.9fr]">
        <h2 className="lp-title">よくあるご質問</h2>

        <div>
          <Accordion type="multiple" defaultValue={OPEN_BY_DEFAULT}>
            {LP_FAQ.map((item, index) => (
              <AccordionItem
                key={item.q}
                value={itemValue(index)}
                className="border-b border-[#d9dedb] first:border-t"
              >
                <AccordionTrigger className="min-h-11 py-4 text-left text-[17px] font-bold leading-relaxed text-[#1b2420] hover:no-underline">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent className="pb-5 text-base leading-[1.8] text-[#56615b]">
                  {item.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </section>
  )
}
