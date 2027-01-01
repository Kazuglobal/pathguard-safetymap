"use client"

import { useRef, useState, type ReactNode } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { AdminModerationReport } from "@/lib/admin-report-moderation-queue"
import { isMaskedMediaKey } from "@/lib/media/url"
import { cn } from "@/lib/utils"

type Photo = { url: string; label: string; alt: string }

/**
 * 審査カードの写真。公開すると、加工画像(もしも画像など)もほかの人に見えるので、見ないまま公開しないように全部出す。
 * 小さいままでは顔やナンバーを見つけられないので、押すと大きく出し、前後へ送れるようにする。
 */
export function ReportModerationPhotos({
  report,
  originalActions,
}: {
  report: Pick<AdminModerationReport, "image_url" | "processed_image_url" | "processed_image_urls">
  /** 元の写真の横に置く操作(ぼかし直し) */
  originalActions?: ReactNode
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  // 閉じたら、押した写真へフォーカスを戻す(DialogTrigger を使わないので、Radix は戻す先を知らない)
  const openedFrom = useRef<HTMLButtonElement | null>(null)
  const original: Photo[] = report.image_url
    ? [{ url: report.image_url, label: "元の写真", alt: "報告の写真" }]
    : []
  const processedUrls = [report.processed_image_url, ...(report.processed_image_urls ?? [])]
    .filter((url): url is string => Boolean(url))
  const processed: Photo[] = [...new Set(processedUrls)].map((url, index) => {
    const label = `加工画像 ${index + 1}`
    return { url, label, alt: label }
  })
  const photos = [...original, ...processed]
  if (photos.length === 0) return null

  const opened = openIndex === null ? null : photos[openIndex]
  const thumbnail = (photo: Photo, index: number, size: string) => (
    <button
      type="button"
      onClick={(event) => {
        openedFrom.current = event.currentTarget
        setOpenIndex(index)
      }}
      aria-label={`${photo.label}を大きく見る`}
      className="block rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <img src={photo.url} alt={photo.alt} loading="lazy" decoding="async" className={cn("rounded object-cover", size)} />
    </button>
  )

  return (
    <div className="mt-3 space-y-3" data-testid="admin-report-photo">
      {/* ぼかしていない写真も、ここ(管理者の画面)では表示する */}
      {original.length > 0 ? (
        <div className="flex flex-wrap items-start gap-3">
          {thumbnail(photos[0], 0, "h-24 w-32")}
          {originalActions}
        </div>
      ) : (
        <p className="text-xs font-medium text-amber-800">元の写真はありません</p>
      )}

      {processed.length > 0 && (
        <div>
          <p className="text-xs font-medium text-foreground">加工画像 {processed.length}枚</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            「承認済」「公開中」「解決済」のあいだは、ほかの人にも見えます。顔やナンバーが写っていないか、押して大きくして確かめてください。
          </p>
          <ul aria-label="加工画像" className="mt-2 flex flex-wrap gap-2">
            {processed.map((photo, index) => (
              <li key={photo.url} className="w-24">
                {thumbnail(photo, original.length + index, "h-[72px] w-24")}
                {!isMaskedMediaKey(photo.url) && (
                  <p className="mt-1 text-xs leading-tight text-muted-foreground">ほかの人には<br />出ません</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Dialog open={opened !== null} onOpenChange={(open) => { if (!open) setOpenIndex(null) }}>
        <DialogContent
          className="sm:max-w-3xl"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            openedFrom.current?.focus()
          }}
        >
          {opened && openIndex !== null && (
            <>
              <DialogHeader>
                <DialogTitle>{opened.label}({openIndex + 1} / {photos.length})</DialogTitle>
                <DialogDescription>顔やナンバーが写っていないか確かめてください。</DialogDescription>
              </DialogHeader>
              {/* key が無いと、次の写真を読み終わるまで前の写真が残り、見出しと食い違う */}
              <img key={opened.url} src={opened.url} alt={opened.alt} className="h-[60vh] w-full object-contain" />
              <div className="flex justify-between gap-2">
                <Button type="button" variant="outline" size="sm" disabled={openIndex === 0} onClick={() => setOpenIndex(openIndex - 1)}>
                  <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
                  前の写真
                </Button>
                <Button type="button" variant="outline" size="sm" disabled={openIndex === photos.length - 1} onClick={() => setOpenIndex(openIndex + 1)}>
                  次の写真
                  <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
