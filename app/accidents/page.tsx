import { Suspense } from 'react'
import AccidentExplorer from '@/components/accidents/explorer'
import { AccidentExplorerIntro } from '@/components/accidents/explorer-intro'
import { publicPageMetadata } from '@/lib/seo'

const DESCRIPTION =
  '警察庁の交通事故オープンデータをもとに、市区町村ごとに歩行者・自転車の事故が多い交差点や道路を調べられます。通学路の危険箇所を点検する際の参考にしてください。'

export const metadata = publicPageMetadata('/accidents', '交通事故が多い場所を地図で調べる', DESCRIPTION)

export default function Page() {
  return (
    <Suspense fallback={
      <main className="min-h-screen bg-paper px-4 py-6 text-ink sm:px-8">
        <div className="mx-auto max-w-6xl">
          <AccidentExplorerIntro />
          <p role="status">読み込み中…</p>
        </div>
      </main>
    }>
      <AccidentExplorer />
    </Suspense>
  )
}
