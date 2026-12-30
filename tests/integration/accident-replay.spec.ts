import { expect, test, type Page } from '@playwright/test'

/** 地図のボタンを9か所ずつ見て、上に乗っているほかの部品を返す */
async function coveredBy(page: Page) {
  const covers: string[] = []
  for (const name of ['検索範囲に戻る', '地図を拡大', '地図を縮小']) {
    const button = page.getByRole('button', { name })
    await expect(button).toBeEnabled({ timeout: 20_000 })
    await button.scrollIntoViewIfNeeded()
    covers.push(...await button.evaluate((element, label) => {
      const { left, top, width, height } = element.getBoundingClientRect()
      return [0.1, 0.5, 0.9].flatMap((x) => [0.1, 0.5, 0.9].map((y) => document.elementFromPoint(left + width * x, top + height * y)))
        .filter((hit) => !element.contains(hit)).map((hit) => `${label}: ${hit?.getAttribute('aria-label') ?? hit?.className ?? '画面の外'}`)
    }, name))
  }
  return covers
}

// 小さいスマホでは、検索の欄や地点のカードに押されて、地図の高さが150pxほどになる。
// 地図のボタンの上に出典の「i」や凡例が乗ると、「縮小」を押したつもりで出典が開いてしまう。
for (const [width, height] of [[320, 568], [360, 640], [640, 587], [390, 844]] as const) {
  test(`事故の再生: ${width}×${height} で、地図のボタンと中心のピンがほかの部品に隠れない`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/accidents/replay')
    expect(await coveredBy(page)).toEqual([])
    const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!
    const [pin, tools] = [await box('[class*="replay_pin"]'), await box('[class*="mapTools"]')]
    const apart = pin.x >= tools.x + tools.width || pin.y >= tools.y + tools.height || pin.x + pin.width <= tools.x || pin.y + pin.height <= tools.y
    expect(apart, `ピン ${JSON.stringify(pin)} / ボタン ${JSON.stringify(tools)}`).toBe(true)

    await page.getByRole('button', { name: '地点を巡る' }).click()
    await expect(page.getByRole('region', { name: '地点ガイド' })).toBeVisible()
    expect(await coveredBy(page), '地点を巡る').toEqual([])

    // 2019〜2025年のデータで0件になる条件。データを足して件数が出るようになったら、別の場所に替える
    await page.goto('about:blank')
    await page.goto('/accidents/replay#latitude=35.862&longitude=139.971&radius=300&time=morning&participant=bicycle')
    await expect(page.getByText('この時間帯の該当地点はありません')).toBeVisible({ timeout: 20_000 })
    expect(await coveredBy(page), '該当地点なし').toEqual([])
  })
}
