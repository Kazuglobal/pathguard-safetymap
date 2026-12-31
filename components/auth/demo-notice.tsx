"use client"

import { useEffect } from "react"

import { toast } from "@/components/ui/use-toast"
import { PRODUCT_FACTS } from "@/lib/product-facts"

const PENDING_KEY = "pathguardian:demo-notice"

/** 入力する画面に移る前に、共用であることをもう一度伝える */
export function showDemoNotice(): void {
  toast({ title: "デモユーザーでログインしました", description: PRODUCT_FACTS.demo.shared })
}

/** ページごと読み込んで移るときに使う。いまの画面のお知らせは読み込みで消えるので、移った先で伝える */
export function showDemoNoticeAfterLoad(): void {
  try {
    sessionStorage.setItem(PENDING_KEY, "1")
  } catch {
    // 保存できない端末では、いまの画面で伝える
    showDemoNotice()
  }
}

/** 読み込みのあとに、残しておいたお知らせを 1 回だけ出す */
export function DemoNotice() {
  useEffect(() => {
    try {
      if (!sessionStorage.getItem(PENDING_KEY)) return
      sessionStorage.removeItem(PENDING_KEY)
    } catch {
      return
    }
    // 受け取る側(Toaster)の準備は、この画面の部品がそろったあと。先に出すと届かない
    setTimeout(showDemoNotice, 0)
  }, [])
  return null
}
