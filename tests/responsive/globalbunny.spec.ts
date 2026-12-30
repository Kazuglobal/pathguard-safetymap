import { expect, test } from "@playwright/test"

test("Globalbunnyの団体紹介をログインせずに読み、問い合わせ先まで移動できる", async ({ page }) => {
  const response = await page.goto("/globalbunny")
  expect(response?.status()).toBe(200)
  await expect(page.getByRole("heading", { level: 1, name: "Globalbunny" })).toBeVisible()
  await expect(page.getByRole("main")).toHaveCount(1)
  await expect(page.getByRole("contentinfo")).toHaveCount(1)
  const profile = page.getByRole("region", { name: "団体概要" })
  await expect(profile.getByText("千葉県柏市", { exact: true })).toBeVisible()
  await expect(profile.getByText("大舘和史", { exact: true })).toBeVisible()
  await expect(profile.getByRole("link", { name: "Globalbunnyの実績と活動内容の詳細" })).toHaveAttribute(
    "href", "https://globalbunny.info/",
  )
  await page.getByRole("navigation", { name: "団体紹介" }).getByRole("link", { name: "活動実績" }).click()
  await expect(page).toHaveURL(/\/globalbunny#history$/)
  await expect(page.getByRole("heading", { name: /デジタル水族館/ })).toBeVisible()
  await expect(page.getByRole("region", { name: "活動実績" })).toContainText("LINEスクール特別賞")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await profile.getByRole("link", { name: /お問い合わせ/ }).click()
  await expect(page).toHaveURL(/\/contact$/)
  await expect(page.getByRole("heading", { level: 1, name: "お問い合わせ・ご要望" })).toBeVisible()
  await expect(page.getByTestId("contact-form")).toBeVisible()
  await page.getByRole("contentinfo").getByRole("link", { name: "運営団体 Globalbunny" }).click()
  await expect(page).toHaveURL(/\/globalbunny$/)
})
