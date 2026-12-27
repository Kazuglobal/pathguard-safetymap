import { test } from "@playwright/test"
import { mockRoutes } from "../fixtures/routes"
import { AuthHelper, hasE2ERegularCredentials, TEST_USERS } from "../utils/auth-helpers"
import { checkLpControls, checkMypageControls, checkRouteControls, checkRouteCreation } from "../utils/safety-layout"

test.use({ reducedMotion: "reduce" })

for (const width of [375, 393, 1440]) {
  test(`LPのタブと比較つまみが左右に収まる ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 })
    await page.goto("/lp")
    await checkLpControls(page)
  })

  test(`通学路・比較結果・マイページが左右に収まる ${width}px`, async ({ page }) => {
    test.skip(!hasE2ERegularCredentials, "ログイン用テストアカウントが必要です")
    await page.setViewportSize({ width, height: 852 })
    await new AuthHelper(page).login(TEST_USERS.regular)
    const routes = mockRoutes.map((route, index) => ({
      ...route,
      name: index === 0 ? "LongRouteName".repeat(7) : route.name,
      distance_meters: null, estimated_time_minutes: null,
    }))
    await page.route("**/api/routes", route => route.fulfill({ json: { routes } }))
    await page.route("**/api/mapbox/geocode?*", route => route.fulfill({ json: [
      { id: "park", center: [139.6917, 35.6895], place_name: "さくら公園" },
      { id: "school", center: [139.7, 35.6905], place_name: "みどり小学校" },
    ] }))
    await page.route("**/api/mapbox/directions", route => route.fulfill({ json: {
      routes: [{ geometry: routes[0].route_geometry, distance: 864, duration: 625 }],
    } }))
    await page.goto("/routes")
    await checkRouteControls(page)
    await checkRouteCreation(page)
    await page.goto("/mypage")
    await checkMypageControls(page)
  })
}
