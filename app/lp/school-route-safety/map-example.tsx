import Image from "next/image"
import { MAP_FIGURES } from "@/lib/seo"

export function MapExample() {
  const { url, ...image } = MAP_FIGURES["/lp/school-route-safety"]
  return (
    <figure className="my-5 overflow-hidden rounded-2xl border border-ink-faint bg-paper-card">
      <Image src={url} {...image} unoptimized className="block h-auto w-full" />
      <figcaption className="border-t border-paper-deep px-4 py-4 leading-7 sm:px-6">
        <p className="text-sm font-bold text-ink-soft">記入例　架空の町の通学路</p>
        <p className="mt-1">旗が集合場所です。緑の矢印に沿って学校まで歩き、気になった2か所に番号を付けました。</p>
        <dl className="mt-3 space-y-3">
          <div>
            <dt className="font-bold">① 公園の角・登校時</dt>
            <dd>塀の先から自転車が来ても見えにくい。角の手前で止まって、左右を見る。</dd>
          </div>
          <div>
            <dt className="font-bold">② 駐車場の出入口・下校時</dt>
            <dd>歩道を横切って車が出てくる。出入口の前で止まり、車が動いていないか確かめる。</dd>
          </div>
        </dl>
      </figcaption>
    </figure>
  )
}
