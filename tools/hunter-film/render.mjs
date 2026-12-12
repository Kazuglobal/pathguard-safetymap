// Run from the repository root: node tools/hunter-film/render.mjs [1..9] [--stills]
// Requires Playwright Chromium (or Edge on Windows) and ffmpeg. No network access.
import { chromium } from "playwright"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { mkdir, writeFile } from "node:fs/promises"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { fileURLToPath } from "node:url"

const args = process.argv.slice(2)
const ids = args.map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 9)
if (!ids.length) for (let n = 1; n <= 9; n++) ids.push(n)
const base = dirname(createRequire(import.meta.url).resolve("three"))
const files = {
  "/scene.mjs": fileURLToPath(new URL("./scene.mjs", import.meta.url)),
  "/three.module.js": resolve(base, "three.module.js"),
  "/three.core.js": resolve(base, "three.core.js"),
  "/RoundedBoxGeometry.js": resolve(base, "../examples/jsm/geometries/RoundedBoxGeometry.js"),
  "/BufferGeometryUtils.js": resolve(base, "../examples/jsm/utils/BufferGeometryUtils.js"),
}
const browser = await chromium.launch({
  channel: process.platform === "win32" ? "msedge" : undefined,
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
})
try {
  const page = await browser.newPage()
  page.on("pageerror", (e) => console.error(e.message))
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/")
      return route.fulfill({
        contentType: "text/html",
        body: '<script type="importmap">{"imports":{"three":"/three.module.js"}}</script><script type="module" src="/scene.mjs"></script>',
      })
    if (files[path]) return route.fulfill({ path: files[path], contentType: "text/javascript" })
    return route.abort()
  })
  await page.goto("http://film.localhost/")
  await page.waitForFunction(() => window.draw !== undefined, null, { timeout: 10000 })
  const output = resolve("public/videos/hunter")
  await mkdir(output, { recursive: true })
  const frame = async (t) => Buffer.from(await page.evaluate((t) => window.draw(t), t), "base64")
  for (const id of ids) {
    await page.evaluate((n) => window.setup(n), id)
    const start = Date.now()
    const name = resolve(output, String(id))
    for (const [key, t] of [
      ["start", -2.4],
      ["stop", 0],
      ["above", 3.45],
    ]) {
      await writeFile(name + "-" + key + ".jpg", await frame(t))
    }
    console.log(id, "stills ms", Date.now() - start)
    if (args.includes("--stills")) continue
    for (const [key, a, b] of [
      ["walk", -2.4, 0],
      ["look", 0, 3.7],
    ]) {
      const ff = spawn(
        "ffmpeg",
        [
          "-loglevel",
          "error",
          "-y",
          "-f",
          "image2pipe",
          "-framerate",
          "20",
          "-c:v",
          "mjpeg",
          "-i",
          "pipe:0",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-crf",
          "19",
          "-movflags",
          "+faststart",
          "-an",
          name + "-" + key + ".mp4",
        ],
        { stdio: ["pipe", "ignore", "inherit"] },
      )
      const result = once(ff, "close")
      const count = Math.round((b - a) * 20)
      for (let f = 0; f <= count; f++)
        if (!ff.stdin.write(await frame(a + f / 20))) await once(ff.stdin, "drain")
      ff.stdin.end()
      if ((await result)[0] !== 0) throw Error("Video encoding failed")
      console.log(id, key, Date.now() - start)
    }
  }
} finally {
  await browser.close()
}
