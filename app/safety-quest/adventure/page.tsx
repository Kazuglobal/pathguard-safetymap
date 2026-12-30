import { Adventure } from "@/components/safety-quest/adventure/adventure"
import { adventurePath, stages } from "@/lib/hunter/adventure/stages"
import { publicPageMetadata } from "@/lib/seo"

export const metadata = publicPageMetadata(
  adventurePath,
  "きけんハンター｜通学路の危険予測ゲーム「ルペとぼうけん」",
  `写真やログインなしで、ルペといっしょに${stages.length}つの通学路の場面を体験。子どもの目線と上からの映像で、危険を予測する練習ができます。`,
)

export default function Page() {
  return <Adventure />
}
