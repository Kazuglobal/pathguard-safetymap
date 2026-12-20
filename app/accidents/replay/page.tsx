import AccidentReplay from '@/components/accidents/replay'
import { publicPageMetadata } from '@/lib/seo'

export const metadata = publicPageMetadata(
  '/accidents/replay',
  '時間帯別の交通事故マップ',
  '住所や学校名を検索して、周辺の交差点や道路で起きた交通事故を時間帯ごとに地図で再生できます。',
)

export default function Page() {
  return <AccidentReplay />
}
