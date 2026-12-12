import { Adventure } from "@/components/safety-quest/adventure/adventure"

export const metadata = {
  title: "きけんハンター | ルペとぼうけん",
  description:
    "写真やログインなしで、ルペといっしょに9つの通学路の場面を体験。子どもの目線と上からの映像で、危険を予測する練習ができます。",
  alternates: { canonical: "/safety-quest/adventure" },
}

export default function Page() {
  return <Adventure />
}
