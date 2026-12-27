import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  replayIntegration: vi.fn((options: unknown) => ({ name: 'Replay', options })),
  getReplay: vi.fn(),
  addEventProcessor: vi.fn(),
  captureRouterTransitionStart: vi.fn(),
}))
vi.mock('@sentry/nextjs', () => sentry)

const SHARED = '#latitude=36.371&longitude=140.477&radius=1000&time=all&participant=all'
const stop = vi.fn()
const start = async (hash: string) => {
  window.history.replaceState(null, '', `/accidents/replay${hash}`)
  vi.resetModules()
  await import('@/instrumentation-client')
  return sentry.init.mock.lastCall![0].integrations as { name: string; options: { block: string[]; maskAttributes: string[] } }[]
}
const changeHash = (hash: string, event: Event = new HashChangeEvent('hashchange')) => {
  window.history.replaceState(null, '', `/accidents/replay${hash}`)
  window.dispatchEvent(event)
}

describe('エラー時の録画に、場所を残さない', () => {
  const listeners: [string, EventListenerOrEventListenerObject][] = []
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://key@example.invalid/1')
    vi.clearAllMocks()
    sentry.getReplay.mockReturnValue({ stop })
    const add = window.addEventListener.bind(window)
    vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject) => { listeners.push([type, listener]); add(type, listener) })
  })
  afterEach(() => {
    for (const [type, listener] of listeners.splice(0)) window.removeEventListener(type, listener)
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    window.history.replaceState(null, '', '/')
  })

  it('ふつうに開いたときは、地図をのぞいて録画する', async () => {
    const [replay, ...others] = await start('')
    expect(others).toEqual([])
    expect(replay.options.block).toContain('.mapboxgl-map')
  })

  it('場所の番号(座標)が入る id も、文字と同じように隠す', async () => {
    const [replay] = await start('')
    expect(replay.options.maskAttributes).toEqual(['title', 'placeholder', 'aria-label', 'id'])
  })

  it('共有リンク(# のうしろに場所)で開いたときは、録画を始めない', async () => {
    expect(await start(SHARED)).toEqual([])
    expect(sentry.replayIntegration).not.toHaveBeenCalled()
  })

  it('あとから同じタブに共有リンクを貼ったら、ためた分を送らずに止める', async () => {
    await start('')
    changeHash('')
    expect(stop).not.toHaveBeenCalled()
    changeHash(SHARED)
    expect(stop).toHaveBeenCalledExactlyOnceWith({ flush: false })
  })

  it('別のページから「戻る」で共有リンクの URL に入ったとき(hashchange は起きず、popstate だけ)も止める', async () => {
    await start('')
    changeHash(SHARED, new PopStateEvent('popstate'))
    expect(stop).toHaveBeenCalledExactlyOnceWith({ flush: false })
  })
})
