// 写真と同じレイヤーで拡大。座標だけが拡大し、線や点は一定の太さを保つ。
import { insideClue } from "@/lib/hunter/photo-clue"
import type { RevealItem } from "@/lib/hunter/reveal"
import type { HunterPoint } from "@/lib/hunter/types"

import { HitKey, TapMarks } from "../hit-outline"
import { RubyText } from "../ruby-text"
import { tokens } from "../theme"

export function RevealPoints({ item, pin, scale }: { item: RevealItem; pin?: HunterPoint; scale: number }) {
  return <TapMarks touch={pin} focus={item.localized ? item.anchor : undefined} scale={scale} />
}

export function RevealKey({ item, pin }: { item: RevealItem; pin?: HunterPoint }) {
  return (
    <div className="text-center text-[13px] font-bold leading-relaxed" style={{ color: tokens.color.ink }}>
      <HitKey localized={Boolean(item.localized)} hasTouch={Boolean(pin)} assisted={Boolean(pin) && !insideClue(pin, item.region)} />
      {item.where && <p className="mt-1"><RubyText text={item.where} /></p>}
      <p className="text-xs" style={{ color: tokens.color.inkSoft }}>
        しるしは ヒントだよ。ほかにも きけんが あるかも。
      </p>
    </div>
  )
}
