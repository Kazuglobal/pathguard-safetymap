import SafetyQuestClient from "./safety-quest-client"
import { publicPageMetadata } from "@/lib/seo"

const DESCRIPTION = "きけんハンターの セーフティクエスト。通学路の危険を、ゲームでさがして学びます。"

export const metadata = publicPageMetadata("/safety-quest", "通学路の危険を学ぶゲーム「セーフティクエスト」", DESCRIPTION)

export default function SafetyQuestPage() {
  return <SafetyQuestClient />
}
