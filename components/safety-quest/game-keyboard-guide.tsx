import type { Ref } from "react"

export function GameKeyboardGuide({ id, ref }: { id: string; ref?: Ref<HTMLParagraphElement> }) {
  return (
    <p
      id={id}
      ref={ref}
      tabIndex={-1}
      className="mb-2 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-xs font-bold leading-5 text-stone-700"
    >
      <span><kbd className="font-bold">Tab</kbd> で画像へ</span>
      <span>→ 矢印キー<span className="sr-only">（やじるしキー）</span>で移動</span>
      <span>→ <kbd className="font-bold">Enter</kbd> で決定</span>
    </p>
  )
}
