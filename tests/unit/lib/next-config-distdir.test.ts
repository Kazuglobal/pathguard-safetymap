import path from "path"
import { pathToFileURL } from "url"

import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@sentry/nextjs", () => ({
  withSentryConfig: (config: unknown) => config,
}))

const configModuleUrl = pathToFileURL(path.resolve(process.cwd(), "next.config.mjs")).href
const originalNextDistDir = process.env.NEXT_DIST_DIR

async function loadConfig(nextDistDir?: string) {
  if (nextDistDir === undefined) {
    delete process.env.NEXT_DIST_DIR
  } else {
    process.env.NEXT_DIST_DIR = nextDistDir
  }

  vi.resetModules()

  return (await import(`${configModuleUrl}?t=${Date.now()}-${Math.random()}`)).default
}

afterEach(() => {
  vi.unstubAllEnvs()
  if (originalNextDistDir === undefined) {
    delete process.env.NEXT_DIST_DIR
  } else {
    process.env.NEXT_DIST_DIR = originalNextDistDir
  }
})

describe("next config distDir", () => {
  it("defaults to .next when NEXT_DIST_DIR is not set", async () => {
    const config = await loadConfig()

    expect(config.distDir).toBe(".next")
  })

  it("uses NEXT_DIST_DIR when provided", async () => {
    const config = await loadConfig(".next-dev")

    expect(config.distDir).toBe(".next-dev")
  })
})

describe("開発版の再コンパイルとファイル配信", () => {
  it("初期描画に Fast Refresh が重なっても開発版にメタデータ待機要素を残さず、本番は既定の配信を使う", async () => {
    vi.stubEnv("NODE_ENV", "development")
    expect((await loadConfig(".next-dev")).htmlLimitedBots?.test("Mozilla/5.0")).toBe(true)
    vi.stubEnv("NODE_ENV", "production")
    expect((await loadConfig()).htmlLimitedBots).toBeUndefined()
  })

  async function configure(dev: boolean, isServer = false) {
    const config = await loadConfig(".next-dev")
    return config.webpack({
      plugins: [], resolve: {}, output: { filename: "static/chunks/[name].js" },
      watchOptions: Object.freeze({ ignored: /node_modules/, aggregateTimeout: 5 }),
    }, { dev, isServer })
  }

  it.each([true, false])("開発中、既存の監視設定を維持しつつ .tmp 出力を除く（server=%s）", async (server) => {
    const { watchOptions } = await configure(true, server)
    expect(watchOptions.aggregateTimeout).toBe(5)
    expect(watchOptions.ignored.test("/repo/node_modules/x.ts")).toBe(true)
    expect(watchOptions.ignored.test("/repo/.tmp/proof.png")).toBe(true)
    expect(watchOptions.ignored.test("C:\\repo\\.tmp\\probe.log")).toBe(true)
    expect(watchOptions.ignored.test("/repo/app/layout.tsx")).toBe(false)
    expect(watchOptions.ignored.test("/repo/app/.tmp-example.ts")).toBe(false)
  })

  it("本番ビルドの監視設定と、サーバーの出力方法は変えない", async () => {
    for (const server of [false, true]) {
      const config = await configure(false, server)
      expect(config.plugins).toEqual([])
      expect(config.watchOptions.ignored.test("/repo/.tmp/test.txt")).toBe(false)
    }
    expect((await configure(true, true)).plugins).toEqual([])
  })

  it("開発用の共通 layout だけを内容別の URL にして、ほかのチャンク名を維持する", async () => {
    const { output } = await configure(true)
    const filename = (name: string) => output.filename({ chunk: { name } })
    expect(filename("app/layout")).toBe("static/chunks/[name]-[contenthash].js")
    expect(filename("app/routes/page")).toBe("static/chunks/[name].js")
    expect(filename("webpack")).toBe("static/chunks/[name].js")
    expect((await configure(true, true)).output.filename).toBe("static/chunks/[name].js")
    expect((await configure(false)).output.filename).toBe("static/chunks/[name].js")
  })

  it("配信中の版と直近の版を残し、ロック中の旧版は次回更新で整理する", async () => {
    const { plugins } = await configure(true)
    const tap = vi.fn()
    const outputPath = path.resolve(".next-dev/dev")
    const unlink = vi.fn((_file, cb) => cb(null))
    unlink.mockImplementationOnce((_file, cb) => cb({ code: "EPERM" }))
    for (const plugin of plugins) {
      plugin.apply({ outputPath, outputFileSystem: { unlink }, hooks: { afterEmit: { tapPromise: tap } } })
    }
    const afterEmit = tap.mock.calls[0][1]
    const emit = (hash: string) => afterEmit({
      entrypoints: new Map([["app/layout", {
        getFiles: () => ["static/chunks/webpack.js", "static/css/app/layout.css", `static/chunks/app/layout-${hash}.js`],
      }]]),
    })
    for (const hash of ["aa", "bb", "cc", "dd", "aa", "../outside"]) await emit(hash)
    expect(unlink).not.toHaveBeenCalled()
    await emit("ee")
    await emit("ff")
    const removed = unlink.mock.calls.map(([file]) => path.relative(outputPath, file).replaceAll("\\", "/"))
    expect(removed).toEqual([
      "static/chunks/app/layout-bb.js",
      "static/chunks/app/layout-bb.js",
      "static/chunks/app/layout-cc.js",
    ])
  })
})
