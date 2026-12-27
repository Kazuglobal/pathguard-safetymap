// URLの検索条件が読めるまで、地図を入れる場所を確保する。
// JSが無効なら待たせず、すぐ下の都道府県別リンクを最初の画面に出す。
export function MapLoading() {
  return (
    <>
      <div role="status" className="mx-auto min-h-svh max-w-6xl px-4 [@media(scripting:none)]:hidden lg:grid lg:grid-cols-[25rem_minmax(0,1fr)] lg:gap-x-5">
        <div className="space-y-3 pb-3">
          <p className="flex min-h-14 items-center rounded-2xl border border-border bg-card px-4 font-bold">地図と事故の一覧を読み込んでいます…</p>
          <div aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
            <div className="h-44 rounded-2xl bg-paper-deep" />
            <div className="grid grid-cols-3 gap-2">
              {[0, 1, 2].map(i => <div key={i} className="h-11 rounded-full bg-paper-deep" />)}
            </div>
            <div className="h-11 rounded-full bg-paper-deep" />
          </div>
        </div>
        <div aria-hidden="true" className="-mx-4 h-[37svh] min-h-[14.5rem] bg-paper-deep lg:mx-0 lg:h-[calc(100dvh-2rem)] lg:max-h-[60rem] lg:rounded-2xl" />
      </div>
      <noscript>
        <p className="mx-auto max-w-6xl px-4">地図の操作にはJavaScriptが必要です。事故件数は下の都道府県別の統計で確認できます。</p>
      </noscript>
    </>
  )
}
