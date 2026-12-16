/**
 * 写真版のブラウザー試遊。認証・Next の画像・顔検出・地図・API は模擬。
 * HunterGame 本体、写真の手動ぼかし、座標変換、理由選択、答え合わせは実物。
 * 実在の通学路写真は使わず、許可したローカル応答以外は通信しない。
 *
 * pnpm install --frozen-lockfile && pnpm exec playwright install chromium
 * node scripts/qa/hunter-photo-journey.cjs drag-miss
 * node scripts/qa/hunter-photo-journey.cjs portrait-rotate-reduce 320 568
 * node scripts/qa/hunter-photo-journey.cjs direct 1280 800
 * node scripts/qa/hunter-photo-journey.cjs retry-zero
 * node scripts/qa/hunter-photo-journey.cjs street-multi 390 844
 * node scripts/qa/hunter-photo-journey.cjs precision-direct 390 844
 * node scripts/qa/hunter-photo-journey.cjs precision-portrait-rotate-reduce 320 568
 *
 * Run at repository root. Separate scenarios with '-' as above. Screenshots
 * use a fresh temp folder. Render timing is sampled rAF, not device GPU time.
 */
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  os = require("node:os")
const { chromium } = require("playwright")
// Resolve esbuild through installed tsx under pnpm instead of adding a new dependency.
let esbuild
try {
  esbuild = require("esbuild")
} catch {
  esbuild = require(require.resolve("esbuild", { paths: [path.dirname(require.resolve("tsx"))] }))
}
const root = process.cwd()
const scenarios = new Set((process.argv[2] || "mobile").split("-"))
const flag = (s) => scenarios.has(s)
const width = Number(process.argv[3]) || 390,
  height = Number(process.argv[4]) || 844
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hunter-qa-"))
console.log("Screenshots:", dir)
const inputDir = root
const portrait = flag("portrait")
const aimX = portrait ? 0.514 : 0.241,
  aimY = 0.598
const ratio = portrait ? 480 / 640 : 1024 / 640
const fixture = {
  sessionId: "sess-1",
  mode: "explore",
  quiz: [],
  safePoints: [
    {
      id: "sp-0",
      type: "白線",
      region: { x: 0.4, y: 0.72, w: 0.2, h: 0.06 },
      whyGood: "みちの さかいが わかるよ",
    },
  ],
  accident: null,
  usedFallback: false,
  hazards: [
    {
      id: "sess-1-0",
      type: "見通しの悪い角",
      region: { x: portrait ? 0.22 : 0.105, y: 0.36, w: portrait ? 0.34 : 0.16, h: 0.33 },
      severity: "high",
      kidExplanation: "かべの むこうから じてんしゃが くるかも。",
      safeAction: "かどの てまえで とまって みぎと ひだりを たしかめよう。",
      confidence: 0.91,
      kind: "blind_corner",
      accidentLink: null,
    },
  ],
}
if (flag("zero")) {
  fixture.mode = "guide"
  fixture.hazards = []
}
if (flag("precision")) {
  const hazard = fixture.hazards[0]
  Object.assign(hazard, {
    region: { x: aimX - 0.16, y: aimY - 0.18, w: 0.31, h: 0.32 },
    hitRegion: { x: aimX - 0.045, y: aimY - 0.055, w: 0.064, h: 0.073 },
    focusPoint: { x: aimX - 0.018, y: aimY - 0.018 },
  })
  fixture.parentNotes = [{
    hazardId: hazard.id,
    evidence: "かどの へいが みちの さきを かくす",
    localized: !flag("uncertain"),
  }]
}
const street = flag("street") ? require("./hunter-street-journey.cjs") : null
street?.configure(fixture, flag)

async function compile() {
  const nextMock = `export default function Image({priority,fill,unoptimized,loader,...p}) {return <img {...p} style={fill?{...p.style,position:'absolute',inset:0,width:'100%',height:'100%'}:p.style} />}`
  const mocks = {
    "next/image": nextMock,
    "next/dynamic": `export default () => ({onConfirm}) => <button style={{margin:48}} onClick={()=>onConfirm({latitude:33.59,longitude:130.4})}>地図の代わりにテスト位置を使用</button>`,
    "next/navigation": `export const useRouter=()=>({push:()=>{}})`,
    "@/lib/media/face-detection": `export function releaseMediaPipeFaceDetector(){}; export async function detectFaces(){return {available:true,faces:[]}}`,
  }
  const plugin = {
    name: "offline",
    setup(build) {
      build.onResolve({ filter: /^(next\/|@\/lib\/media\/face-detection)/ }, ({ path }) =>
        path in mocks ? { path, namespace: "mock" } : undefined,
      )
      build.onLoad({ filter: /.*/, namespace: "mock" }, (a) => ({
        contents: mocks[a.path],
        loader: "tsx",
        resolveDir: inputDir,
      }))
    },
  }
  const result = await esbuild.build({
    absWorkingDir: inputDir,
    stdin: {
      contents: `import {createRoot} from 'react-dom/client';import {HunterGame} from '@/components/safety-quest/hunter/hunter-game'; createRoot(document.querySelector('#root')).render(<HunterGame userId="test-user" />)`,
      loader: "tsx",
      resolveDir: inputDir,
    },
    external: ["react-map-gl/mapbox", "mapbox-gl/dist/mapbox-gl.css"],
    alias: { "@": inputDir },
    jsx: "automatic",
    bundle: true,
    write: false,
    minify: true,
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [plugin],
    outfile: "browser.js",
  })
  const config = require("tailwindcss/loadConfig")(path.join(inputDir, "tailwind.config.ts"))
  config.content = [inputDir + "/{components,lib,app}/**/*.{ts,tsx}"]
  const css = await require("postcss")([require("tailwindcss")(config)]).process(
    fs.readFileSync(path.join(inputDir, "app/globals.css"), "utf8"),
    { from: undefined },
  )
  return {
    js: result.outputFiles.find((f) => f.path.endsWith(".js")).text,
    css: css.css + "\n" + (result.outputFiles.find((f) => f.path.endsWith(".css"))?.text || ""),
  }
}

async function photo(page) {
  const source = path.join(root, "public/videos/hunter/1-stop.jpg")
  if (!portrait) return source
  // 同じ架空の街角から画面の左側だけを切り出し、縦長カメラを再現。
  const base64 = await page.evaluate(
    async (data) => {
      const img = new Image()
      img.src = "data:image/jpeg;base64," + data
      await img.decode()
      const canvas = document.createElement("canvas")
      canvas.width = 480
      canvas.height = 640
      canvas.getContext("2d").drawImage(img, 0, 0, 480, 640, 0, 0, 480, 640)
      return canvas.toDataURL("image/jpeg").split(",")[1]
    },
    fs.readFileSync(source, "base64"),
  )
  return { name: "portrait.jpg", mimeType: "image/jpeg", buffer: Buffer.from(base64, "base64") }
}

async function drag(page, mobile, start, end, steps) {
  const cdp = mobile ? await page.context().newCDPSession(page) : null
  async function touch(type, point) {
    await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] })
  }
  if (mobile) await touch("touchStart", start)
  else {
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
  }
  for (let i = 1; i <= steps; i++) {
    const x = start.x + ((end.x - start.x) * i) / steps
    const y = start.y + ((end.y - start.y) * i) / steps
    if (mobile) await touch("touchMove", { x, y })
    else await page.mouse.move(x, y)
  }
  if (mobile) {
    await touch("touchEnd")
    await cdp.detach()
  } else await page.mouse.up()
}

async function sampleFrames(page, from = 0) {
  return page.evaluate((index) => {
    const samples = window.samples.slice(index)
    const d = samples
      .slice(1)
      .map((n, i) => n - samples[i])
      .sort((a, b) => a - b)
    if (!d.length) return { frames: 0 }
    return {
      frames: d.length,
      fps: +((d.length * 1000) / (samples.at(-1) - samples[0])).toFixed(1),
      p95ms: +d[Math.floor(d.length * 0.95)].toFixed(2),
      maxms: +d.at(-1).toFixed(2),
    }
  }, from)
}

async function run() {
  const bundle = await compile()
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  })
  const mobile = width < 800
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    reducedMotion: flag("reduce") ? "reduce" : "no-preference",
    serviceWorkers: "block",
  })
  const retry = flag("retry"),
    analysisCount = retry ? 2 : 1
  let dragSample
  page.setDefaultTimeout(9000)
  const errors = [],
    external = [],
    analyze = [],
    sessions = []
  page.on("pageerror", (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on("console", (m) => {
    if (m.type() === "error") {
      if (retry && m.text().includes("503") && m.location().url.endsWith("/api/hunter/analyze")) return
      errors.push(m.text())
      console.log(m.text())
    }
  })
  if (street) {
    await page.addInitScript(() => {
      window.gpsAttempts = 0
      const track = () => { window.gpsAttempts++ }
      Object.defineProperty(navigator, "geolocation", {
        value: { getCurrentPosition: track, watchPosition: track, clearWatch() {} },
      })
    })
  }
  let selectedPinOnly = true
  await page.addInitScript(() => {
    localStorage.setItem("hunter:onboarded:v1", "1")
    window.samples = []
    function tick(t) {
      window.samples.push(t)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page.route("**/*", async (route) => {
    const req = route.request(),
      u = new URL(req.url())
    if (u.host !== "hunter.invalid") {
      external.push(u.host)
      return route.abort()
    }
    if (u.pathname === "/safety-quest/hunter")
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"><body><div id="root"></div><script src="/app.js"></script></body></html>',
      })
    if (u.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: bundle.css })
    if (u.pathname === "/app.js") return route.fulfill({ contentType: "application/javascript", body: bundle.js })
    if (u.pathname === "/api/hunter/analyze") {
      const { imageBase64, consent, save, pin } = req.postDataJSON()
      selectedPinOnly &&= pin?.latitude === 33.59 && pin?.longitude === 130.4
      analyze.push({ encoded: /^data:image\/(jpeg|webp|png);base64,/.test(imageBase64), consent, save })
      if (retry && analyze.length === 1)
        return route.fulfill({ status: 503, json: { error: "解析に失敗しました。もう一度お試しください。" } })
      return route.fulfill({ json: fixture })
    }
    if (u.pathname === "/api/hunter/session") {
      sessions.push(req.postDataJSON())
      return route.fulfill({
        json: {
          mode: "explore",
          score: 150,
          matches: 1,
          total: 1,
          comboMax: 1,
          pointsAwarded: 0,
          understood: 1,
          accuracy: flag("miss") ? 50 : 100,
          rules: sessions.at(-1)?.rules ?? 3,
          budget: 4,
          misses: flag("miss") ? 1 : 0,
          discoveries: [{ hazardId: "sess-1-0", understood: true }],
          missionsCompleted: [],
        },
      })
    }
    if (/^\/images\/hunter\/[\w.-]+$/.test(u.pathname))
      return route.fulfill({ path: path.join(root, "public", u.pathname) })
    external.push(u.pathname)
    return route.abort()
  })
  const btn = (name) => page.getByRole("button", { name }).first()
  const act = async (loc) => (mobile ? loc.tap() : loc.click())
  const snap = async (name) => {
    await page.waitForTimeout(380)
    await page.screenshot({ path: path.join(dir, name + ".png"), scale: "css" })
    const size = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      innerWidth,
      document.documentElement.scrollHeight,
      innerHeight,
      Math.round(scrollY),
    ])
    if (size[0] > size[1] + 1) throw Error(name + ": horizontal overflow " + JSON.stringify(size))
    console.log(name, size.join(" "))
  }
  try {
    await page.goto("https://hunter.invalid/safety-quest/hunter")
    await btn(/ぼうけんスタート/).waitFor()
    await snap("01-home")
    await act(btn(/ぼうけんスタート/))
    await page.locator("#hunter-photo-album").waitFor({ state: "attached" })
    await snap("02-pick")

    await page.locator("#hunter-photo-album").setInputFiles(await photo(page))
    await btn(/この しゃしんを つかう/).waitFor()
    await snap("03-mask")
    const canvas = page.locator("canvas").first()
    await canvas.scrollIntoViewIfNeeded()
    const c = await canvas.boundingBox()
    await drag(
      page,
      mobile,
      { x: c.x + c.width * 0.7, y: c.y + c.height * 0.24 },
      { x: c.x + c.width * 0.88, y: c.y + c.height * 0.31 },
      6,
    )
    await page.getByText(/かくした ばしょ 1こ/).waitFor()
    await page.waitForTimeout(420)
    await act(btn(/この しゃしんを つかう/))
    await act(btn(/地図の代わり/))
    await btn(/OK！はじめる/).waitFor()
    await snap("04-consent")
    assert.equal(analyze.length, 0)
    await act(btn(/OK！はじめる/))
    if (retry) {
      await page.getByText(/解析に失敗しました/).waitFor()
      await snap("04-retry")
      await act(btn(/OK！はじめる/))
    }
    if (flag("zero")) {
      await btn(/^もどる$/).waitFor()
      await page.getByText("あんぜん さがし", { exact: true }).first().waitFor()
      assert.equal(await page.getByText("たんけんモード", { exact: true }).count(), 0)
      if (street) assert.equal(await page.getByRole("button", { name: /もしも\s*たいけん/ }).count(), 0)
      await snap("05-guide")
      await act(btn(/^もどる$/))
      await btn(/ぼうけんスタート/).waitFor()
      assert.equal(sessions.length, 0)
    } else if (street) {
      await street.run({ page, flag, act, snap, sampleFrames, analyze, sessions })
    } else {
      const mode = page.getByText("たんけんモード", { exact: true }).first()
      await mode.waitFor()
      await snap("05-mode")
      await act(mode)
      const surface = btn(/しゃしんの上を タップ/)
      await surface.waitFor()
      await snap("06-explore")
      async function point(fx, fy) {
        await surface.scrollIntoViewIfNeeded()
        const p = await surface.boundingBox()
        const w = Math.min(p.width, p.height * ratio),
          h = w / ratio
        return { x: p.x + (p.width - w) / 2 + w * fx, y: p.y + (p.height - h) / 2 + h * fy }
      }
      async function press({ x, y }) {
        if (mobile) await page.touchscreen.tap(x, y)
        else await page.mouse.click(x, y)
      }
      if (flag("miss")) {
        await press(await point(0.86, 0.82))
        await snap("06-miss")
        assert.equal(await page.getByRole("dialog").count(), 0)
      }
      if (flag("precision")) {
        // Inside the broad AI context, but outside the small actionable hazard region.
        // A wide box is an explanation aid, not a physically verified target.
        const near = await point(aimX - 0.058, aimY - 0.01)
        await press(near)
        const pin = page.locator("[data-tap-point]").first()
        await pin.waitFor()
        const pinBox = await pin.boundingBox()
        assert(pinBox && Math.abs(pinBox.x + pinBox.width / 2 - near.x) <= 4 && Math.abs(pinBox.y + pinBox.height / 2 - near.y) <= 4, "user pin stays within 4 CSS px of the actual touch")
        await snap("06-near-precision")
        assert.equal(await page.getByRole("dialog").count(), 0, "background near the corner must not be a hit")
      }
      const useLens = !flag("direct")
      if (useLens) {
        const lens = btn(/3ばい レンズ/)
        await act(lens)
        await snap("07-lens")
        if (flag("rotate")) {
          await page.setViewportSize({ width: height, height: width })
          await snap("07-rotate")
        }
        const target = await point(aimX, aimY)
        if (flag("drag")) {
          const start = await point(0.82, 0.4)
          const marker = await page.evaluate(() => window.samples.length)
          await drag(page, mobile, start, target, 75)
          dragSample = await sampleFrames(page, marker)
        } else await press(target)
        if (flag("rotate")) {
          await snap("08-rotated")
          await page.setViewportSize({ width, height })
        }
        await snap("08-aim")
        assert.equal(await page.getByRole("dialog").count(), 0)
        await act(btn(/ここを しらべる/))
      } else await press(await point(aimX, aimY))
      await page.getByRole("dialog").waitFor()
      await snap("09-reason")
      await act(btn(/角の むこうが 見えない から/))
      const check = btn(/ぜんぶ みつけた！こたえあわせへ/)
      await check.waitFor()
      await snap("10-found")
      await act(check)
      await page.getByRole("group", { name: "こたえあわせの しゃしん" }).waitFor()
      await snap("11-reveal")
      await act(btn(/1ばんから みる/))
      await btn(/ぜんたいを みる/).waitFor()
      await snap("12-detail")
      if (flag("precision")) {
        const touch = page.locator("circle[data-touch-pin]")
        const hint = page.locator("circle[data-photo-hint]")
        await touch.first().waitFor()
        assert(await page.getByText("おした ところ", { exact: true }).count())
        if (flag("uncertain")) {
          assert.equal(await hint.count(), 0, "uncertain evidence is not an exact AI marker")
          assert(await page.getByText(/この あたりを かくにん/).count())
        } else {
          await hint.first().waitFor()
          assert(await page.locator("line[data-touch-to-hint]").count())
          assert(await page.getByText("みる ところ", { exact: true }).count())
          assert.notEqual(await touch.first().getAttribute("cx"), await hint.first().getAttribute("cx"), "the actual press and suggested feature are plotted separately")
        }
      }
      await act(btn(/しるしを かくして さがす/))
      if (flag("precision")) {
        assert.equal(await page.locator("circle[data-touch-pin],circle[data-photo-hint]").count(), 0)
      }
      const recall = btn(/おもいだした ばしょを タップ/)
      await recall.scrollIntoViewIfNeeded()
      const box = await recall.boundingBox()
      await press({ x: box.x + box.width * 0.86, y: box.y + box.height * 0.35 })
      await page.getByText(/しるしは べつの ところ/).waitFor()
      await recall.scrollIntoViewIfNeeded()
      const b = await recall.boundingBox()
      await press({ x: b.x + b.width * aimX, y: b.y + b.height * aimY })
      await page.getByText(/おもいだせたね！/).waitFor()
      await snap("12-recall")
      assert.equal(sessions.length, 1)
      await act(btn(/けっかを みる/))
      await btn(/こたえあわせを もういちど/).waitFor()
      await snap("13-result")
      await act(btn(/こたえあわせを もういちど/))
      await act(btn(/けっかに もどる/))
      await act(btn(/ほかの あそびかた/))
      await mode.waitFor()
      assert.equal(sessions.length, 1)
      const scored = sessions[0]
      assert.equal(scored.rules, 3)
      assert.equal(scored.mode, "explore")
      assert.equal(scored.taps.length, 1 + Number(flag("miss")) + Number(flag("precision")))
      const last = scored.taps.at(-1)
      assert.equal(last.reason, "blind_corner")
      assert(Math.abs(last.x - aimX) < 0.02 && Math.abs(last.y - aimY) < 0.02)
    }
    assert.equal(selectedPinOnly, true, "only the confirmed test pin may be used")
    assert.deepEqual(analyze, Array(analysisCount).fill({ encoded: true, consent: true, save: false }))
    assert.deepEqual(external, [])
    assert.deepEqual(errors, [])
    console.log(
      JSON.stringify({ stats: await sampleFrames(page), dragSample, errors, external, taps: sessions[0]?.taps }),
    )
  } catch (err) {
    console.error((await page.locator("body").innerText()).slice(0, 800))
    await page.screenshot({ path: path.join(dir, "failure.png"), scale: "css" })
    throw err
  } finally {
    await browser.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
