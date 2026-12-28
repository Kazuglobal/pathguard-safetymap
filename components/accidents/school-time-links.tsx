import Link from 'next/link'

import { explorerPath } from '@/lib/accidents/explorer-url'
import { DEFAULT_FILTERS, type Participant } from '@/lib/accidents/places'

type Props = { prefecture: string; municipality?: string; participant?: Participant }

export function SchoolTimeLinks({ prefecture, municipality = '', participant = 'all' }: Props) {
  const href = (time: 'morning' | 'afternoon') => explorerPath({
    area: { prefecture, municipality },
    filters: { ...DEFAULT_FILTERS, time, participant },
    placeId: '',
  })

  const button = 'inline-flex min-h-12 flex-1 flex-col items-center justify-center rounded-xl border border-forest-strong px-2 py-2 text-center text-sm font-bold leading-5'
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <Link href={href('morning')} prefetch={false} className={`${button} bg-forest-strong text-white hover:bg-ink`}>
        <span>朝の事故マップ</span><span className="text-xs">平日7〜8時台</span>
      </Link>
      <Link href={href('afternoon')} prefetch={false} className={`${button} bg-white text-forest-strong hover:bg-paper`}>
        <span>午後の事故マップ</span><span className="text-xs">平日14〜16時台</span>
      </Link>
    </div>
  )
}
