import * as Sentry from '@sentry/nextjs'

import { scrubPII } from './lib/sentry/scrub-pii'
import { scrubBreadcrumbUrls, scrubEventUrls, scrubReplayFrameUrls, scrubSpanUrls } from './lib/sentry/scrub-urls'

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN

if (dsn) {
  // 事故の再生の共有リンクは、# のうしろに場所が入る。録画には URL がそのまま残る記録があり(始めと、1分ごと)、消す処理も通らない。
  // # があるときは録画を始めず、あとから付いたときは、ためた分を送らずに止める
  const hasHash = () => window.location.hash !== ''
  const stopIfShared = () => { if (hasHash()) void Sentry.getReplay()?.stop({ flush: false }) }
  window.addEventListener('hashchange', stopIfShared)
  // 別のページから「戻る」で共有リンクの URL に入ったときは、hashchange は起きず、こちらだけが起きる
  window.addEventListener('popstate', stopIfShared)
  Sentry.init({
    dsn,
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
    replaysOnErrorSampleRate: 1.0,
    // 通常時の画面の録画はしない。エラーが起きたときだけ、文字と画像を隠して記録する(UIUX改装 項目60・プライバシーポリシー 6.)
    replaysSessionSampleRate: 0,
    // URL のクエリ(住所の検索語・地図の表示範囲など)は送らない(lib/sentry/scrub-urls.ts)
    beforeSend: (event) => scrubEventUrls(scrubPII(event)),
    beforeSendTransaction: (event) => scrubEventUrls(event),
    beforeSendSpan: scrubSpanUrls,
    beforeBreadcrumb: scrubBreadcrumbUrls,
    integrations: hasHash() ? [] : [
      Sentry.replayIntegration({
        maskAllText: true,
        blockAllMedia: true,
        // はじめの3つは既定。事故マップの一覧のカードは、id に場所の番号(座標)が入る
        maskAttributes: ['title', 'placeholder', 'aria-label', 'id'],
        // 地図は録画に入れない(出典のリンクに、見ている場所の座標が入る)
        block: ['.mapboxgl-map'],
        beforeAddRecordingEvent: scrubReplayFrameUrls,
      }),
    ],
    debug: process.env.NODE_ENV === 'development',
    enabled: process.env.NODE_ENV !== 'test',
  })
  // 録画のイベント(見たページの URL の一覧)にも同じ処理をする
  Sentry.addEventProcessor((event) => scrubEventUrls(event))
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
