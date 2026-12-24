import Link from 'next/link'
import { MapPinned, ChevronRight } from 'lucide-react'

export function AccidentExplorerIntro() {
  return (
    <>
      <h1 className="text-2xl font-bold sm:text-3xl">あなたの街の交通事故が多い場所を調べる</h1>
      <p className="mb-4 mt-2 leading-6">
        警察庁の交通事故オープンデータをもとに、地域や移動の種類を選んで事故の多い場所を地図で確認できます。
        {" "}<a className="underline underline-offset-4" href="/lp/school-route-safety">通学路の危険箇所を親子で点検する方法</a>
      </p>
      <Link href="/accidents/replay" className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-forest-strong px-4 py-2 font-bold text-white">
        <MapPinned size={20} aria-hidden />住所・学校名から周辺の事故を再生<ChevronRight size={18} aria-hidden />
      </Link>
    </>
  )
}
