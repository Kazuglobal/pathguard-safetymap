import { test, expect, type Page } from "@playwright/test"
import { stages } from "../../lib/hunter/adventure/stages"
import { shelfKey } from "../../lib/hunter/adventure/progress"

const path = "/safety-quest/adventure"

test("画像の操作案内から Tab・矢印・Enter で危険箇所を選べる", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(path)
  await page.getByRole("button", { name: new RegExp(stages[0].title) }).first().click()
  const aim = page.getByRole("button", { name: /きになる ばしょ/ })
  await expect(page.getByText("Tab で画像へ")).toBeVisible()
  await expect(aim).toHaveAccessibleDescription(/Tab.*矢印キー.*Enter/)
  await page.keyboard.press("Tab")
  await expect(aim).toBeFocused()
  // 最初のステージの壁は画像の左側。
  for (let i = 0; i < 7; i++) await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("button", { name: new RegExp(stages[0].predict[0]) })).toBeVisible()
})

async function play(page: Page, id: number, video: boolean) {
  const stage = stages[id - 1]
  const [x, y, w, h] = stage.region
  const aim = page.getByRole("button", { name: /きになる ばしょ/ })
  if (video)
    await expect
      .poll(() => page.locator("video").evaluateAll((v) => (v[0] as HTMLVideoElement)?.currentTime || 0))
      .toBeGreaterThan(0)
  await expect(aim).toBeVisible({ timeout: 12000 })
  const rect = (await aim.boundingBox())!
  if (id === 1) await page.getByRole("button", { name: /ヒントを/ }).click()
  await aim.click({
    position: { x: (rect.width * (x + w / 2)) / 100, y: (rect.height * (y + h / 2)) / 100 },
  })
  await page.getByRole("button", { name: new RegExp(stage.predict[0]) }).click()
  await page.getByRole("button", { name: new RegExp(stage.options[0]) }).click()
  if (video)
    await expect
      .poll(() => page.locator("video").evaluateAll((v) => (v[0] as HTMLVideoElement)?.currentTime || 0))
      .toBeGreaterThan(0)
  await expect(page.getByRole("button", { name: "つぎの ぼうけん" })).toBeVisible({ timeout: 13000 })
  await page.getByRole("button", { name: "ノートを みる" }).click()
}

for (const mode of ["video", "still", "failure"] as const) {
  test("all guest missions with " + mode, async ({ page }) => {
    test.setTimeout(240000)
    if (mode === "still") await page.emulateMedia({ reducedMotion: "reduce" })
    if (mode === "failure") await page.route("**/videos/hunter/*.mp4", (r) => r.abort())
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    await page.goto(path)
    for (const stage of stages) {
      await page
        .getByRole("button", { name: new RegExp(stage.title) })
        .first()
        .click()
      await play(page, stage.id, mode === "video")
    }
    await page.reload()
    await expect(page.getByText("9 / 9 まい")).toBeVisible()
    const shelf = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), shelfKey)
    expect(shelf.books[0].records).toHaveLength(9)
    expect(errors).toEqual([])
  })
}

test("separates siblings and allows guest play after cancelling login", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(path)
  await page.getByRole("button", { name: /ぼうけん スタート/ }).click()
  await play(page, 1, false)
  await page.getByRole("button", { name: "ほしの ノート" }).click()
  await page.getByRole("button", { name: "ノートを ふやす" }).click()
  await expect(page.getByText("0 / 9 まい")).toBeVisible()
  await page.reload()
  await page.getByRole("button", { name: "つきの ノート" }).click()
  await page.getByRole("button", { name: /ほしの ノート/ }).click()
  await expect(page.getByText("1 / 9 まい")).toBeVisible()
  await page.route("**/api/safety-quest/notebooks", (r) => r.fulfill({ status: 401, json: {} }))
  await page.getByRole("button", { name: /引き継ぎ/ }).click()
  await expect(page.getByRole("link", { name: "ログインして確認する" })).toHaveAttribute(
    "href",
    /next=.*adventure/,
  )
  await page.keyboard.press("Escape")
  await expect(page.getByRole("button", { name: /ぼうけん スタート/ })).toBeEnabled()
})

test("uses the photo theme with the active notebook and never requests another analysis", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  let requests = 0
  page.on("request", (req) => {
    if (req.url().includes("/api/hunter/")) requests++
  })
  await page.goto(path + "?practice=1")
  await expect(page.locator("#mission")).toHaveText(stages[3].title)
  await page.getByRole("button", { name: /ぼうけん スタート/ }).click()
  await play(page, 4, false)
  await page.goto(path + "?practice=1")
  await expect(page.locator("#mission")).toHaveText(stages[4].title)
  await page.getByRole("button", { name: /ほしの ノート/ }).click()
  await page.getByRole("button", { name: "ノートを ふやす" }).click()
  await expect(page.locator("#mission")).toHaveText(stages[3].title)
  expect(requests).toBe(0)
})

test("requires confirmation, preserves local progress on interrupted transfer and allows retry", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  let requests = 0
  const account = { owner: "test", name: "test", revision: 0, books: [] }
  await page.route("**/api/safety-quest/notebooks", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: account })
    requests++
    if (requests === 1) return route.abort()
    const body = route.request().postDataJSON()
    expect(body).toMatchObject({ confirmed: true, owner: "test", revision: 0, book: { symbol: 0 } })
    expect(body.book.records).toHaveLength(1)
    return route.fulfill({ json: { revision: 1, books: [body.book], saved: body.book } })
  })
  await page.goto(path)
  await page.getByRole("button", { name: /ぼうけん スタート/ }).click()
  await play(page, 1, false)
  await page.goto(path + "?sync=1")
  const confirm = page.getByRole("button", { name: /確認して保存する/ })
  await expect(confirm).toBeVisible()
  expect(requests).toBe(0)
  await confirm.click()
  await expect(page.getByRole("status").filter({ hasText: /通信が中断/ })).toBeVisible()
  await confirm.click()
  await expect(page.getByRole("status").filter({ hasText: /保存しました/ })).toBeVisible()
  await page.keyboard.press("Escape")
  await page.reload()
  await expect(page.getByText("1 / 9 まい")).toBeVisible()
  expect(requests).toBe(2)
})

test("can complete the first road with keyboard only when persistent storage is unavailable", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("Storage disabled")
      },
    })
  })
  await page.goto(path)
  await expect(page.getByRole("alert").filter({ hasText: "自動保存できません" })).toBeVisible()
  await page.getByRole("button", { name: /ぼうけん スタート/ }).press("Enter")
  const aim = page.getByRole("button", { name: /きになる ばしょ/ })
  for (let i = 0; i < 6; i++) await aim.press("ArrowLeft")
  await aim.press("Enter")
  await page.getByRole("button", { name: stages[0].predict[0] }).press("Enter")
  await page.getByRole("button", { name: stages[0].options[0] }).press("Enter")
  await expect(page.getByText(/カードを ゲット/)).toBeVisible()
})

test("the clue is selectable across phone, landscape and desktop widths", async ({ page }) => {
  test.setTimeout(180000)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(path)
  for (const [width, height] of [
    [360, 740],
    [375, 812],
    [390, 844],
    [768, 1024],
    [1280, 800],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    for (const stage of stages) {
      await page
        .getByRole("button", { name: new RegExp(stage.title) })
        .first()
        .click()
      const aim = page.getByRole("button", { name: /きになる ばしょ/ })
      await expect(aim).toBeVisible()
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width)
      const rect = (await aim.boundingBox())!
      expect(rect.width / rect.height).toBeCloseTo(1.6, 1)
      const [x, y, w, h] = stage.region
      const touch = (a: number, b: number) =>
        aim.click({ position: { x: (rect.width * a) / 100, y: (rect.height * b) / 100 } })
      await touch(x + w / 2, y - 3)
      await expect(page.getByText(/もうすこし さがして/)).toBeVisible()
      await touch(x + w / 2, y + 2)
      await expect(page.getByRole("button", { name: stage.predict[0] })).toBeVisible()
      await page.getByRole("button", { name: "もどる", exact: true }).click()
    }
  }
})
