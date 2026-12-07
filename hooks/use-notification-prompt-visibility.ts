"use client"

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import {
  NAME_REMOVAL_NOTICE_KEY,
  PRIVACY_NOTICE_CLOSED_EVENT,
} from '@/components/notices/privacy-update-notice'
import { shouldShowTutorial } from '@/lib/tutorial-storage'

export function useNotificationPromptVisibility(dismissedKey: string, eligible: boolean) {
  const pathname = usePathname()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!eligible) {
      setVisible(false)
      return
    }

    const canShowNow = () => {
      try {
        if (localStorage.getItem(dismissedKey)) return false
        if (pathname === '/landing' && shouldShowTutorial()) return false
        return localStorage.getItem(NAME_REMOVAL_NOTICE_KEY) === '1'
      } catch {
        return false
      }
    }

    const canShow = canShowNow()
    setVisible(canShow)
    if (canShow) return

    const onNoticeClosed = () => setVisible(canShowNow())
    window.addEventListener(PRIVACY_NOTICE_CLOSED_EVENT, onNoticeClosed)
    return () => window.removeEventListener(PRIVACY_NOTICE_CLOSED_EVENT, onNoticeClosed)
  }, [dismissedKey, eligible, pathname])

  const hide = () => setVisible(false)
  const dismiss = () => {
    try {
      localStorage.setItem(dismissedKey, '1')
    } catch {
      // 保存できない場合も、この画面の案内は閉じる。
    }
    hide()
  }

  return { visible: eligible && visible, hide, dismiss }
}
