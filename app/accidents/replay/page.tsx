import AccidentReplay from '@/components/accidents/replay'
import { publicPageMetadata } from '@/lib/seo'

export const metadata = publicPageMetadata(
  '/accidents/replay',
  '時間帯別の交通事故マップ',
  '住所や学校名から、登下校の時間や歩行者・自転車に関係する交通事故を調べられます。時間帯ごとの再生や、事故の多い地点を順に見ることができます。',
)

export default function Page() {
  return <AccidentReplay />
}
