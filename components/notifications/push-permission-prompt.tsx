"use client"

import { Bell, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePushSubscription } from '@/hooks/use-push-subscription'
import { useNotificationPromptVisibility } from '@/hooks/use-notification-prompt-visibility'

const DISMISSED_KEY = 'push_prompt_dismissed'

export function PushPermissionPrompt() {
  const { state, subscribe } = usePushSubscription()
  const { visible, hide, dismiss } = useNotificationPromptVisibility(DISMISSED_KEY, state === 'unsubscribed')

  const handleSubscribe = async () => {
    await subscribe()
    hide()
  }

  if (!visible) return null

  return (
    <div className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+6.5rem)] left-4 right-4 z-50 mx-auto max-w-sm rounded-xl border bg-card p-4 shadow-lg md:bottom-6 md:left-auto md:right-6 md:mx-0">
      <button
        onClick={dismiss}
        className="absolute right-3 top-3 rounded p-1 text-muted-foreground hover:text-foreground"
        aria-label="閉じる"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-start gap-3">
        <Bell className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="flex-1">
          <p className="text-sm font-medium">通学路の安全情報を通知で受け取る</p>
          <p className="mt-1 text-xs text-muted-foreground">
            登録した通学路近くの危険報告やニュースをお知らせします
          </p>
          <Button
            size="sm"
            className="mt-3 w-full"
            onClick={handleSubscribe}
          >
            通知を許可する
          </Button>
        </div>
      </div>
    </div>
  )
}
