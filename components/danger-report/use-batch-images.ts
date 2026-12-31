"use client"

import { useEffect, useRef, useState } from "react"

import { useToast } from "@/components/ui/use-toast"
import { allPrompts, type DisasterPrompt } from "@/lib/disaster-scenario-prompts"
import { handleError } from "@/lib/error-handler"
import { ImageLimitError, throwIfImageLimited } from "@/lib/image-generation-limit"
import { compressImage } from "@/lib/image-utils"
import { appendImageGenerationContext } from "@/lib/system-a-simulation"
import type { BatchProgress, BatchSimulationImage } from "./simulation-generation-panel"

const PAUSE_MS = 2000
const ASK_AGAIN = "失敗した画像は、時間をおいてもう一度押すと、頼み直せます。"

/** どの写真と場所の結果か、できた画像、まだの絵(頼む順)。まだの絵が無くなったら、次は全部を頼む */
type Made = { photo: File | null; place: string; images: BatchSimulationImage[]; waiting: DisasterPrompt[] }

type Answer =
  | { kind: "made"; image: BatchSimulationImage }
  /** この場所では、何度頼んでも作れない(AI は呼ばれず、1 日の枚数も減らない) */
  | { kind: "not-here"; reason: string }
  /** 浸水の想定を、いまは確かめられない(AI は呼ばれず、1 日の枚数も減らない) */
  | { kind: "unsure"; reason: string }
  /** AI に頼んだが、見せられる画像にならなかった(1 日の枚数は減っている) */
  | { kind: "failed"; reason: string }
  /** 回数の上限で断られた。続けて頼んでも断られる */
  | { kind: "limit"; reason: string }

/** 前の続きに使えるもの。写真が変われば何も使えない。場所が変われば、浸水の想定を確かめる絵だけを頼み直す */
function carryOver(made: Made, photo: File | null, place: string): Pick<Made, "images" | "waiting"> {
  if (!photo || made.photo !== photo) return { images: [], waiting: [] }
  if (made.place === place) return made
  const flood = allPrompts.filter((prompt) => prompt.requiresFloodGate)
  return {
    images: made.images.filter(({ promptId }) => !flood.some(({ id }) => id === promptId)),
    waiting: [...made.waiting.filter((prompt) => !prompt.requiresFloodGate), ...flood],
  }
}

/** 1 枚の結果を覚える。失敗した絵は列のうしろへ回すので、毎回失敗する絵があっても、ほかの絵に番が回る */
function remember(made: Made, prompt: DisasterPrompt, answer: Exclude<Answer, { kind: "limit" }>): Made {
  const waiting = made.waiting.filter((other) => other !== prompt)
  if (answer.kind === "failed" || answer.kind === "unsure") return { ...made, waiting: [...waiting, prompt] }
  const others = made.images.filter(({ promptId }) => promptId !== prompt.id)
  return { ...made, waiting, images: answer.kind === "made" ? [...others, answer.image] : others }
}

type Options = {
  photo: File | null
  location: [longitude: number, latitude: number] | null
  /** data URL を、画面に出す URL とファイルにする。URL の後始末は呼ぶ側がする */
  toImageFile: (dataUrl: string, filename: string, signal?: AbortSignal) => Promise<{ file: File; blobUrl: string }>
}

/**
 * くわしい設定の「全プロンプト一括生成」。頼むたびに 1 日の枚数が減るので、むだに頼まない。
 * - もう一度押したら、まだの絵だけを頼む。全部そろっていれば、作り直す(次に頼む枚数は nextCount)
 * - できていた画像は、新しい画像ができるまで消さない(上限で断られると、その日は作り直せない)
 * - 上限で断られたときと、続けて 2 回失敗したときは、残りを頼まない
 * - 写真を替えた・消した・フォームを閉じたときと、stop を呼んだときも、残りを頼まない
 */
export function useBatchImages({ photo, location, toImageFile }: Options) {
  const { toast } = useToast()
  const [made, setMade] = useState<Made>({ photo: null, place: "", images: [], waiting: [] })
  const [progress, setProgress] = useState<BatchProgress | null>(null)
  const [loading, setLoading] = useState(false)
  const [showResults, setShowResults] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [photo])

  const place = String(location)
  const { images, waiting } = carryOver(made, photo, place)
  const prompts = waiting.length > 0 ? waiting : allPrompts

  const askForImage = async (prompt: DisasterPrompt, photoToSend: File, signal: AbortSignal): Promise<Answer> => {
    const form = new FormData()
    form.append("image", photoToSend)
    form.append("prompt", prompt.prompt)
    form.append("generationMode", "disaster")
    form.append("promptId", prompt.id)
    appendImageGenerationContext(form, "custom", location)
    try {
      const response = await fetch("/api/gemini/generate-image", { method: "POST", body: form, signal })
      await throwIfImageLimited(response)
      const body = await response.json()
      if (response.status === 422) {
        return { kind: body.reason === "unavailable" ? "unsure" : "not-here", reason: body.error || ASK_AGAIN }
      }
      if (!response.ok) throw new Error(`image generation failed: ${response.status}`)
      const dataUrl: string | undefined = body.images?.[0]?.dataUrl
      // 画像の確認に通らなかったときは、200 で理由だけが返る
      if (!dataUrl) return { kind: "failed", reason: body.warning || ASK_AGAIN }
      const { file, blobUrl } = await toImageFile(dataUrl, `batch-${prompt.id}.png`, signal)
      const { id, name, shortName, targetAudience } = prompt
      return { kind: "made", image: { promptId: id, name, shortName, targetAudience, blobUrl, file } }
    } catch (error) {
      if (signal.aborted) throw error
      if (error instanceof ImageLimitError) return { kind: "limit", reason: error.message }
      console.warn("batch image generation failed", error)
      return { kind: "failed", reason: ASK_AGAIN }
    }
  }

  const askInTurn = async (currentPhoto: File, signal: AbortSignal) => {
    const photoToSend = await compressImage(currentPhoto, { targetMaxSize: 1.5 * 1024 * 1024 })
    const reasons: string[] = []
    let stoppedBy: string | undefined
    let failuresInARow = 0
    for (const [index, prompt] of prompts.entries()) {
      if (signal.aborted) return
      setProgress({ current: index + 1, total: prompts.length, currentName: prompt.name })
      const answer = await askForImage(prompt, photoToSend, signal)
      if (signal.aborted) return
      if (answer.kind === "limit") {
        stoppedBy = answer.reason
        break
      }
      setMade((prev) => remember(prev, prompt, answer))

      if (answer.kind === "made") failuresInARow = 0
      else reasons.push(answer.reason)
      if (answer.kind === "failed") failuresInARow += 1

      if (index === prompts.length - 1) break
      if (failuresInARow === 2) {
        stoppedBy = "続けて作れなかったので、残りは頼んでいません。"
        break
      }
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
    }

    // どの終わり方でも、作れなかった理由を全部伝える
    const description = [...new Set([stoppedBy, ...reasons])].filter(Boolean).join(" ")
    if (stoppedBy) toast({ title: "一括生成を途中で止めました", description, variant: "destructive" })
    else if (reasons.length > 0) toast({ title: `${reasons.length}枚は作れませんでした`, description })
  }

  const generate = async () => {
    if (!photo) {
      toast({
        title: "元写真をアップロードしてください",
        description: "「元写真」タブから通学路の写真を撮影またはアップロードしてください。",
        variant: "destructive",
      })
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setMade({ photo, place, images, waiting: prompts })
    setLoading(true)
    setShowResults(true)
    try {
      await askInTurn(photo, controller.signal)
    } catch (error) {
      if (controller.signal.aborted) return
      toast({
        title: "一括生成に失敗しました",
        description: handleError(error, "時間をおいて再度お試しください。"),
        variant: "destructive",
      })
    } finally {
      setProgress(null)
      setLoading(false)
    }
  }

  return {
    // 頼んだ順ではなく、いつも同じ順に並べる
    images: allPrompts.flatMap((prompt) => made.images.filter(({ promptId }) => promptId === prompt.id)),
    progress,
    loading,
    showResults,
    setShowResults,
    nextCount: prompts.length,
    generate,
    stop: () => abortRef.current?.abort(),
  }
}
