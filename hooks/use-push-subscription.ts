"use client"

import { useState, useEffect, useCallback, useRef } from 'react'
import type { NotificationPreferences } from '@/lib/notifications/builders'
import { getStoredRegion } from '@/lib/user-region'

/**
 * Base64URL → Uint8Array 変換 (VAPID公開鍵用)
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = atob(base64)
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)))
}

export type PushSubscriptionState =
  | 'loading'
  | 'unavailable'
  | 'unsupported'
  | 'denied'
  | 'subscribed'
  | 'unsubscribed'

export interface UsePushSubscriptionReturn {
  state: PushSubscriptionState
  preferences: NotificationPreferences
  subscribe: () => Promise<void>
  unsubscribe: () => Promise<void>
  updatePreferences: (prefs: Partial<NotificationPreferences>) => Promise<boolean | void>
  isSavingPreferences?: boolean
  preferenceError?: string | null
  /** 既存の条件を取得できなかったときだけ、編集に代えて再取得を提供する。 */
  retryPreferences?: () => void
}

const DEFAULT_PREFERENCES: NotificationPreferences = {
  danger_reports: true,
  news: true,
  magazine: true,
  local_alerts: true,
  daily_digest: true,
}

type SavedSubscription =
  | { kind: 'saved'; preferences: Partial<NotificationPreferences> }
  /** サーバーに購読が無い(180日、更新も配信もなく消えた・別のアカウントでログインしている など) */
  | { kind: 'missing' }
  /** 通信の失敗などで分からない */
  | { kind: 'unknown' }

async function fetchSavedSubscription(endpoint: string): Promise<SavedSubscription> {
  try {
    const res = await fetch(`/api/push/subscribe?endpoint=${encodeURIComponent(endpoint)}`)
    if (!res.ok) return { kind: 'unknown' }

    const data = (await res.json()) as {
      subscribed?: boolean
      preferences?: Partial<NotificationPreferences> | null
    }

    if (data.subscribed === false) return { kind: 'missing' }
    if (
      data.subscribed !== true ||
      !data.preferences ||
      typeof data.preferences !== 'object' ||
      Array.isArray(data.preferences)
    ) {
      return { kind: 'unknown' }
    }
    return { kind: 'saved', preferences: data.preferences }
  } catch {
    return { kind: 'unknown' }
  }
}

async function getExistingPushSubscription(): Promise<PushSubscription | null> {
  if (typeof window === 'undefined') return null
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null

  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

export async function syncPushSubscriptionRegion(prefecture: string): Promise<void> {
  try {
    const sub = await getExistingPushSubscription()
    if (!sub) return

    const res = await fetch('/api/push/subscribe', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpoint: sub.endpoint,
        // 地域の同期では通知設定を上書きしない。
        preferences: {},
        prefecture,
      }),
    })

    if (!res.ok) {
      console.error('[push] sync region API error', res.status)
    }
  } catch (err) {
    console.error('[push] sync region error', err)
  }
}

export function usePushSubscription(): UsePushSubscriptionReturn {
  const [state, setState] = useState<PushSubscriptionState>('loading')
  const [subscription, setSubscription] = useState<PushSubscription | null>(null)
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_PREFERENCES)
  const [preferenceError, setPreferenceError] = useState<string | null>(null)
  const [isSavingPreferences, setSavingPreferences] = useState(false)
  const [preferencesUnavailable, setPreferencesUnavailable] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const saving = useRef(false)

  const retryPreferences = useCallback(() => {
    setState('loading')
    setLoadAttempt(attempt => attempt + 1)
  }, [])

  // 初回表示と再試行のどちらでも、端末とサーバーの両方で購読を確認する。
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setState('unsupported')
      return
    }

    let cancelled = false
    const checkState = async () => {
      try {
        // ready は SW 未登録だと永久に解決しないため使わない。
        // getRegistration() は未登録なら undefined を返すので、
        // 未購読ユーザーでも 'unsubscribed' へ確実に遷移できる
        const sub = await getExistingPushSubscription()
        if (cancelled) return
        const permission = Notification.permission

        if (permission === 'denied') {
          setState('denied')
          return
        }

        if (sub) {
          const saved = await fetchSavedSubscription(sub.endpoint)
          if (cancelled) return
          if (saved.kind === 'missing') {
            // ブラウザには購読が残っていても、サーバーに無ければ通知は届かない。
            // 「通知をオンにする」からもう一度登録できるよう、未購読として見せる
            setSubscription(null)
            setState('unsubscribed')
            return
          }
          // 端末の購読が有効でも、保存済みのルートや時間帯が不明なら編集は許可しない。
          setPreferencesUnavailable(saved.kind === 'unknown')
          if (saved.kind === 'saved') {
            // 後から追加されたキー（daily_digest等）を持たない既存行はデフォルトで補完する
            setPreferences({ ...DEFAULT_PREFERENCES, ...saved.preferences })
          }
          setSubscription(sub)
          setState('subscribed')
        } else {
          setSubscription(null)
          setState('unsubscribed')
        }
      } catch {
        if (cancelled) return
        setSubscription(null)
        // 端末の照会失敗を「未購読」とすると、再登録で以前の条件が消えてしまう。
        setState('unavailable')
      }
    }

    void checkState()
    return () => { cancelled = true }
  }, [loadAttempt])

  const subscribe = useCallback(async () => {
    // 再登録も条件を上書きするため、未購読と確認できたときだけ許可する。
    if (state !== 'unsubscribed' || !('serviceWorker' in navigator)) return

    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
    if (!vapidPublicKey) {
      console.error('[push] NEXT_PUBLIC_VAPID_PUBLIC_KEY not set')
      return
    }

    try {
      // 通知許可はユーザージェスチャの活性中に取る必要がある(特にiOS Safari)ため、
      // SWの有効化待ちより先にリクエストする
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'unsubscribed')
        return
      }

      // Service Worker 登録
      await navigator.serviceWorker.register('/sw.js')
      // ready はSWのinstall失敗時に永久に解決しないため、タイムアウトで打ち切って
      // ボタンが無反応のままになるのを防ぐ(checkStateと同じ理由でreadyを無条件に待たない)
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('service worker ready timeout')), 10_000)
        ),
      ])

      // プッシュサブスクリプション作成
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
      })

      const subJson = sub.toJSON()
      const keys = subJson.keys as { p256dh: string; auth: string }

      // サーバーに登録
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          p256dh: keys.p256dh,
          auth: keys.auth,
          preferences,
          prefecture: getStoredRegion(),
        }),
      })

      if (!res.ok) {
        console.error('[push] subscribe API error', await res.text())
        return
      }

      setSubscription(sub)
      setPreferencesUnavailable(false)
      setState('subscribed')
    } catch (err) {
      console.error('[push] subscribe error', err)
    }
  }, [preferences, state])

  const unsubscribe = useCallback(async () => {
    if (!subscription) return

    try {
      const res = await fetch('/api/push/unsubscribe', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      })

      if (!res.ok && res.status !== 404) {
        console.error('[push] unsubscribe API error', res.status)
        return
      }

      // ブラウザのサブスクリプションを解除
      await subscription.unsubscribe()

      setSubscription(null)
      setState('unsubscribed')
    } catch (err) {
      console.error('[push] unsubscribe error', err)
    }
  }, [subscription])

  const updatePreferences = useCallback(
    async (prefs: Partial<NotificationPreferences>) => {
      if (saving.current || state !== 'subscribed' || !subscription || preferencesUnavailable) return false
      saving.current = true
      setSavingPreferences(true)
      setPreferenceError(null)
      const previousPrefs = preferences
      setPreferences({ ...preferences, ...prefs })

      try {
        const res = await fetch('/api/push/subscribe', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: subscription.endpoint,
            preferences: prefs,
            // 設定更新のタイミングで通知の地域出し分け先も同期する
            prefecture: getStoredRegion(),
          }),
        })

        if (!res.ok) {
          setPreferences(previousPrefs)
          setPreferenceError(res.status === 400 ? '通知できる通学路と条件を選び直してください。' : '設定を保存できませんでした。もう一度お試しください。')
          return false
        }
        return true
      } catch {
        setPreferences(previousPrefs)
        setPreferenceError('設定を保存できませんでした。通信を確認してください。')
        return false
      } finally {
        saving.current = false
        setSavingPreferences(false)
      }
    },
    [preferences, subscription, preferencesUnavailable, state]
  )

  return {
    state, preferences, subscribe, unsubscribe, updatePreferences, isSavingPreferences, preferenceError,
    retryPreferences: state === 'unavailable' || (state === 'subscribed' && preferencesUnavailable)
      ? retryPreferences
      : undefined,
  }
}
