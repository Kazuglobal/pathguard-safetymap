import AccidentReplay from '@/components/accidents/replay'
import { ACCIDENT_SOURCE } from '@/lib/accidents/prefectures'
import { absoluteUrl, breadcrumbList, jsonLdString, publicPageMetadata } from '@/lib/seo'

const path = '/accidents/replay'
const title = '時間帯別の交通事故マップ'
const description = '住所や学校名から、歩行者や自転車が関わる交通事故を調べられます。登下校の時間帯に絞り、事故の多い地点を地図で順に再生できます。'
export const metadata = publicPageMetadata(path, title, description)

const schema = {
  '@context': 'https://schema.org', '@type': 'WebPage', name: title, description,
  url: absoluteUrl(path), inLanguage: 'ja-JP', citation: ACCIDENT_SOURCE,
  isPartOf: { '@id': absoluteUrl('/#website') },
  breadcrumb: breadcrumbList([{ name: '交通事故マップ', path: '/accidents' }, { name: title, path }]),
}

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(schema) }} />
      <AccidentReplay />
    </>
  )
}
