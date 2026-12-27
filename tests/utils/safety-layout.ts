import { expect, type Page } from "@playwright/test"

/** 横スクロールを隠しただけの退行も、操作部品の右端で検出する。 */
export async function expectControlsToFit(page: Page, selector: string) {
  await expect.poll(async () => page.evaluate(async (query) => {
    await document.fonts.ready
    const root = document.documentElement
    const width = root.clientWidth
    const issues: string[] = []
    if (root.scrollWidth > width || document.body.scrollWidth > width) issues.push("page")
    for (const node of document.querySelectorAll<HTMLElement>(query)) {
      const bounds = node.getBoundingClientRect()
      if (bounds.width < 2 || bounds.height < 2 || getComputedStyle(node).visibility === "hidden") continue
      let left = 0
      let right = width
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowX === "visible") continue
        const box = parent.getBoundingClientRect()
        left = Math.max(left, box.left)
        right = Math.min(right, box.right)
      }
      if (bounds.left < left - 1 || bounds.right > right + 1) {
        issues.push(node.dataset.testid || node.getAttribute("aria-label") || node.tagName)
      }
    }
    return issues
  }, selector)).toEqual([])
}

export async function checkLpControls(page: Page) {
  const tabs = page.locator(".lp-tabs")
  await expect(tabs.first()).toBeVisible()
  for (const group of await tabs.all()) {
    const last = group.getByRole("button").last()
    await last.click()
    await expect(last).toHaveAttribute("aria-pressed", "true")
  }
  const slider = page.getByRole("slider", { name: "いつもと災害のあとの境目" })
  for (const key of ["Home", "End"]) {
    await slider.press(key)
    await expect(slider).toHaveAttribute("aria-valuenow", (await slider.getAttribute(key === "Home" ? "aria-valuemin" : "aria-valuemax"))!)
    await expectControlsToFit(page, "main :is(a, button, summary, [role=slider]), .lp-tabs button, [role=slider], header a, header button")
  }
}

export async function checkRouteControls(page: Page) {
  const compare = page.getByTestId("compare-route-button")
  const controls = '[data-testid="route-manager"] :is(button, input, textarea, a):not(.mapboxgl-ctrl-attrib-button)'
  await expect(compare.first()).toBeVisible()
  await expectControlsToFit(page, controls)
  await compare.nth(0).click()
  await compare.nth(1).click()
  const result = page.getByTestId("route-comparison-table")
  await expect(result).toBeFocused()
  await expect(result).toBeInViewport()
  await expect(result).toContainText("推薦を保留")
  await expect(result).not.toContainText("おすすめ")
  await expect(result.getByText("ルート更新日時", { exact: false })).toHaveCount(2)
  await expectControlsToFit(page, controls)
  await page.reload()
  await expect(result).toBeVisible()
  await expect(compare.nth(0)).toHaveAttribute("aria-pressed", "true")
  await expect(compare.nth(1)).toHaveAttribute("aria-pressed", "true")
  await page.getByTestId("add-route-button").click()
  await expect(page.getByTestId("route-name-input")).toBeDisabled()
  await expectControlsToFit(page, controls)
}

export async function checkMypageControls(page: Page) {
  await expect(page.getByRole("heading", { name: /こんにちは/ })).toBeVisible()
  await expect(page.locator("#settings")).toBeVisible()
  await expectControlsToFit(page, "#settings :is(button, input, a, select), main :is(button, a, summary)")
}

/** 検索結果と徒歩経路はテスト側で用意する。実データの保存はしない。 */
export async function checkRouteCreation(page: Page) {
  const search = page.locator("#route-search")
  for (const place of ["さくら公園", "みどり小学校"]) {
    await search.fill(place)
    await search.press("Enter")
    await page.getByRole("button", { name: place }).click()
  }
  const check = page.getByTestId("route-line-confirm")
  const name = page.getByTestId("route-name-input")
  const save = page.getByTestId("save-route-button")
  await expect(check).toBeEnabled()
  await expect(name).toBeDisabled()
  await expect(page.getByTestId("route-progress")).toContainText("線を確認")
  await check.check()
  await expect(save).toBeDisabled()
  await name.fill("朝の通学路")
  await expect(save).toBeEnabled()
  await expectControlsToFit(page, '[data-testid="route-creation-panel"] :is(button, input, textarea):not(.mapboxgl-ctrl-attrib-button)')
  await page.getByTestId("undo-point-button").click()
  await expect(check).not.toBeChecked()
  await expect(name).toBeDisabled()
  await expect(save).toBeDisabled()
}
