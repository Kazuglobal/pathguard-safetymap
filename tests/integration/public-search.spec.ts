import { expect, test, type Page } from '@playwright/test'

// JSの転送だけを止め、検索から開いた直後のHTMLと、操作可能になった画面を比較する。
async function beforeHydration(page: Page, path: string, check: () => Promise<void>) {
  let resume!: () => void
  const ready = new Promise<void>(resolve => { resume = resolve })
  await page.route(/\/_next\/static\/.*\.js(?:\?|$)/, async route => {
    await ready
    await route.continue()
  })
  try {
    await page.goto(path, { waitUntil: 'commit' })
    await expect(page.locator('h1')).toBeVisible()
    await check()
  } finally {
    resume()
  }
}

async function expectFirstCover(page: Page, section: 'school-route-news' | 'safe-magazine') {
  const selector = `a[href^="/${section}/"] picture img`
  const covers = page.locator(selector)
  await expect(covers.first()).toHaveAttribute('loading', 'eager')
  await expect(covers.first()).toHaveAttribute('fetchpriority', 'high')
  await expect(page.locator(`${selector}[fetchpriority="high"]`)).toHaveCount(1)
  await expect(covers.nth(1)).toHaveAttribute('loading', 'lazy')
}

test.describe('公開ページの検索導線', () => {
  test('地図の読み込みで都道府県のリンクが画面外へ飛ばない', async ({ page }) => {
    const regions = page.locator('#prefectures')
    await beforeHydration(page, '/accidents', async () => {
      // 開発時のストリーミング用の非表示要素を除き、読み上げ対象のステータスを確かめる。
      await expect(page.getByRole('status').filter({ hasText: '地図と事故の一覧を読み込んでいます…' })).toBeVisible()
      await expect(regions.locator('a')).toHaveCount(47)
      await expect(regions).not.toBeInViewport()
    })
    await expect(page.getByRole('searchbox', { name: '町の名前・学校の名前でさがす' })).toBeVisible()
    await expect(page.getByRole('region', { name: '地図', exact: true })).toBeVisible()
    await expect(regions).not.toBeInViewport()
  })

  test('交通事故マップはアプリを先読みせず、ホームへの移動と戻る操作ができる', async ({ page }) => {
    const destinations = new Set<string>()
    page.on('request', request => {
      const url = new URL(request.url())
      if (url.origin === new URL(page.url()).origin && ['/landing', '/map', '/login'].includes(url.pathname)) {
        destinations.add(url.pathname)
      }
    })
    await page.goto('/accidents')
    await expect(page.locator('#place-list-title')).toBeVisible()
    await expect(page.getByTestId('site-footer')).toHaveCount(1)
    expect([...destinations]).toEqual([])
    await page.locator('header a[href="/landing"]').click()
    await expect(page).toHaveURL(/\/landing$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByTestId('site-footer')).toHaveCount(1)
    await page.goBack()
    await expect(page).toHaveURL(/\/accidents$/)
    await expect(page.getByRole('region', { name: '地図', exact: true })).toBeVisible()
    await expect(page.getByTestId('site-footer')).toHaveCount(1)
  })

  test('紹介ページはJSの起動を待たずに道と生け垣を同じ位置に描く', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const stage = page.getByRole('region', { name: '6歳の目の高さで通学路を見る体験' })
    const photos = stage.locator('img[src*="/road."], img[src*="/hedge."]')
    const bounds = () => photos.evaluateAll(images => images.flatMap(image => {
      const { x, y, width, height } = image.getBoundingClientRect()
      return [x, y, width, height]
    }))
    let initial: number[] = []
    await beforeHydration(page, '/lp', async () => {
      await expect(stage).not.toHaveAttribute('data-ready', 'true')
      await expect(photos).toHaveCount(2)
      // 画面を回転するときに前のサイズを1フレーム残さない。
      await expect(stage).toHaveCSS('transition-property', 'none')
      await expect(photos.last()).toHaveCSS('transition-property', 'none')
      await expect.poll(() => photos.evaluateAll(images => images.every(image =>
        image instanceof HTMLImageElement && image.naturalWidth > 0))).toBe(true)
      await expect(photos.last()).toBeVisible()
      initial = await bounds()
    })
    await expect(stage).toHaveAttribute('data-ready', 'true')
    const loaded = await bounds()
    expect(loaded).toHaveLength(8)
    loaded.forEach((value, i) => expect(Math.abs(value - initial[i])).toBeLessThan(1))
  })

  test('時間帯別マップからJSなしでも統計表や通学路の点検方法に進める', async ({ browser, baseURL, viewport }) => {
    const page = await browser.newPage({ baseURL, viewport, javaScriptEnabled: false })
    try {
      await page.goto('/accidents/replay')
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      await expect(page.getByText(/地図の再生にはJavaScript/)).toBeVisible()
      await expect(page.getByText('周辺の事故を集計中…')).not.toBeVisible()
      await expect(page.getByRole('button', { name: '地点を巡る' })).toHaveCount(0)
      const links = page.getByRole('navigation', { name: '地図とあわせて読む' })
      await expect(links.getByRole('link', { name: /市区町村/ })).toHaveAttribute('href', '/accidents/prefectures#regions')
      await expect(links.getByRole('link', { name: /通学路/ })).toHaveAttribute('href', '/lp/school-route-safety')
      await page.emulateMedia({ media: 'print' })
      await expect(links).toBeVisible()
      await expect(page.getByText(/おやこで歩く.*通学路チェックシート/)).not.toBeVisible()
      await page.emulateMedia({ media: 'screen' })
      await page.setViewportSize({ width: 740, height: 360 })
      await expect(page.locator('main')).toHaveCSS('display', 'block')
      await expect(links).toBeVisible()
      if (viewport) await page.setViewportSize(viewport)
      await links.getByRole('link', { name: /時間帯別/ }).click()
      await expect(page).toHaveURL(/\/accidents\/prefectures#hourly$/)
      await expect(page.locator('#hourly tbody tr')).toHaveCount(24)
      await expect(page.locator('a[href="/accidents/replay"]')).toBeVisible()
    } finally {
      await page.close()
    }
  })

  test('時間帯別マップの使い方から関連資料を開け、印刷時はシートだけになる', async ({ page }) => {
    await page.goto('/accidents/replay')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('交通事故マップ')
    await expect(page.locator('noscript:visible')).toHaveCount(0)
    await page.getByRole('button', { name: '使い方とデータについて' }).click()
    const links = page.getByRole('dialog').getByRole('navigation', { name: '地図とあわせて読む' })
    await expect(links.getByRole('link', { name: /時間帯別/ })).toHaveAttribute('href', '/accidents/prefectures#hourly')
    await expect(links.getByRole('link', { name: /通学路/ })).toHaveAttribute('href', '/lp/school-route-safety')
    await page.emulateMedia({ media: 'print' })
    await expect(page.locator('h1:visible')).toHaveText(/通学路チェックシート/)
    await expect(links).not.toBeVisible()
    await page.emulateMedia({ media: 'screen' })
    await page.getByRole('button', { name: '説明を閉じる' }).click()
  })

  test('初回HTMLから都道府県別統計をたどり、市区町村の地図を選べる', async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, javaScriptEnabled: false, reducedMotion: 'reduce' })
    try {
      await page.goto('/accidents')
      const prefectures = page.locator('#prefectures a')
      await expect(prefectures).toHaveCount(47)
      await expect(page.locator('#prefectures')).toBeInViewport()
      const tokyo = page.getByRole('link', { name: '東京都', exact: true })
      await expect(tokyo).toHaveAttribute('href', '/accidents/prefectures/13')
      const [tokyoPage] = await Promise.all([
        page.waitForResponse(response => response.request().isNavigationRequest()
          && new URL(response.url()).pathname === '/accidents/prefectures/13'),
        tokyo.click(),
      ])
      expect(tokyoPage.status()).toBe(200)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('東京都の交通事故統計')
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/accidents\/prefectures\/13$/)
      await expect(page.locator('#hourly tbody tr')).toHaveCount(24)
      await expect(page.getByRole('link', { name: '千代田区', exact: true }))
        .toHaveAttribute('href', '/accidents?prefecture=13&municipality=13101')
      await page.locator('nav a[href="#weekday-towns"]').click()
      const chiyoda = page.locator('#weekday-towns tbody').filter({ hasText: '千代田区' })
      await expect(chiyoda).toBeVisible()
      await expect(chiyoda.locator('td')).toHaveText(['277', '60', '98', '523', '100', '155'])
      await chiyoda.getByRole('link').click()
      await expect(page).toHaveURL(/\/accidents\/prefectures\/13#weekday-13101$/)
      await expect(chiyoda).toBeInViewport({ ratio: 0.95 })
      await page.goto('/accidents/prefectures/14#weekday-14150')
      await expect(page.locator('#weekday-14150')).toBeInViewport({ ratio: 0.95 })
      await expect(page.locator('#weekday-14150')).toContainText('朝2,040件（歩行者228件、自転車882件）')
      const okinawa = await page.goto('/accidents/prefectures/47')
      expect(okinawa?.status()).toBe(200)
      await expect(page.locator('#municipalities')).toContainText('市区町村不明')
      const missing = await page.goto('/accidents/prefectures/99')
      expect(missing?.status()).toBe(404)
    } finally {
      await page.close()
    }
  })

  test('前の町があれば選択欄を閉じ、直接開いた地域の指定を優先する', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('pathguardian:accidents-area:v1', JSON.stringify({ prefecture: '08', town: '08201' }))
    })
    await page.goto('/accidents')
    await expect(page.getByRole('heading', { name: '水戸市で事故が多い場所' })).toBeVisible()
    await expect(page.getByRole('searchbox')).toHaveCount(0)
    await page.goto('/accidents?prefecture=13&municipality=13101')
    await expect(page.getByRole('heading', { name: '千代田区で事故が多い場所' })).toBeVisible()
    await expect(page.getByRole('searchbox')).toHaveCount(0)
  })

  test('全国の交差点の表から、保存した町の影響を受けず該当地点と同じ件数を開ける', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('pathguardian:accidents-area:v1', JSON.stringify({ prefecture: '08', town: '08201' }))
    })
    await page.goto('/accidents/prefectures')
    await page.locator('nav a[href="#intersections"]').click()
    const row = page.locator('#intersections tbody tr').filter({ hasText: '大原交差点' })
    await expect(row.locator('td')).toHaveText(['86', '3', '11'])
    await row.getByRole('link').click()
    await expect(page).toHaveURL(/\/accidents\?prefecture=13&kind=intersection&place=3567255-13966062$/)
    await expect(page.getByRole('heading', { name: '東京都で事故が多い場所' })).toBeVisible()
    const selected = page.locator('ol button[aria-expanded="true"]').filter({ hasText: '大原交差点' })
    await expect(selected).toBeVisible()
    await expect(selected).toContainText('86件')
  })

  test('県別の通学路資料から同じ市の件数と事故マップを開ける', async ({ page }) => {
    await page.goto('/accidents/prefectures/14')
    await page.locator('nav a[href="#school-route"]').click()
    const sources = page.locator('#school-route')
    await expect(sources).toBeInViewport()
    await sources.getByText(/神奈川県のほかの資料/).click()
    const city = sources.getByRole('group', { name: '横須賀市の通学路資料と事故統計' })
    await expect(city.getByRole('link', { name: /合同点検/ })).toHaveAttribute('href', /^https:\/\/www\.city\.yokosuka\.kanagawa\.jp\//)
    await city.getByRole('link', { name: /平日/ }).click()
    await expect(page.locator('#weekday-14201')).toBeInViewport({ ratio: 0.95 })
    await expect(page.locator('#weekday-14201')).toContainText('横須賀市')
    await city.getByRole('link', { name: /交通事故マップ/ }).click()
    await expect(page).toHaveURL(/\/accidents\?prefecture=14&municipality=14201$/)
    await expect(page.getByRole('heading', { name: '横須賀市で事故が多い場所' })).toBeVisible()
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/accidents$/)
  })

  test('保存した町があっても都道府県一覧のリンク先に戻れる', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('pathguardian:accidents-area:v1', JSON.stringify({ prefecture: '08', town: '08201' }))
    })
    await page.goto('/accidents/prefectures/13')
    await page.getByRole('link', { name: 'ほかの都道府県' }).click()
    await expect(page).toHaveURL(/\/accidents\/prefectures$/)
    await expect(page.getByRole('heading', { name: '全国の交通事故統計' })).toBeInViewport()
    await expect(page.locator('#regions a')).toHaveCount(47)
    await expect(page.getByRole('link', { name: '北海道', exact: true })).toBeInViewport()
  })

  test('通学路の資料は選んだ市区町村に対応し、朝と午後の事故マップに地域と条件が引き継がれる', async ({ page }) => {
    const picker = page.locator('#local-maps')
    const region = picker.getByRole('combobox', { name: '都道府県', exact: true })
    const town = picker.getByRole('combobox', { name: '市区町村', exact: true })
    await beforeHydration(page, '/lp/school-route-safety', async () => {
      await expect(region).toBeDisabled()
      await expect(picker.locator('#school-sources')).toBeVisible()
    })
    await expect(region).toBeEnabled()
    await expect(town).toBeDisabled()
    await region.selectOption('14')
    await town.selectOption('14152')
    const status = picker.getByRole('status')
    await expect(status).toContainText('相模原市中央区')
    const counts = picker.locator('[aria-live="polite"]')
    await expect(counts).toContainText('朝81件')
    await expect(counts).toContainText('午後98件')
    await expect(status.getByRole('link')).toHaveAttribute('href', /^https:\/\/www\.city\.sagamihara\.kanagawa\.jp\//)
    await town.selectOption('14102')
    await expect(status.getByRole('link')).toHaveAttribute('href', /^https:\/\/www\.city\.yokohama\.lg\.jp\//)
    await town.selectOption('14131')
    await expect(status.getByRole('link')).toHaveAttribute('href', /^https:\/\/www\.city\.kawasaki\.jp\//)
    await town.selectOption('14201')
    await expect(status.getByRole('link')).toHaveAttribute('href', /^https:\/\/www\.city\.yokosuka\.kanagawa\.jp\//)
    await town.selectOption('14204')
    await expect(status.getByRole('link')).toHaveCount(0)
    await expect(status).toContainText('鎌倉市 通学路 合同点検')
    await town.selectOption('14150')
    await expect(picker.getByRole('link', { name: /相模原市全体の件数と区別の表/ })).toHaveAttribute('href', '/accidents/prefectures/14#weekday-14150')
    await region.selectOption('22')
    await town.selectOption('22138')
    await expect(counts).toContainText('浜松市全体')
    await expect(counts).toContainText('朝321件')
    await expect(picker.getByRole('link', { name: /浜松市全体の件数/ })).toHaveAttribute('href', '/accidents/prefectures/22#weekday-22130')
    await expect(picker.getByRole('link', { name: /朝の事故マップ/ })).toHaveAttribute('href', /municipality=22138&/)
    await region.selectOption('13')
    await expect(town).toHaveValue('')
    await expect(counts).toContainText('朝3,342件')
    await expect(counts).not.toContainText('浜松市')
    await expect(picker.getByRole('link', { name: '東京都の時間帯別の表とCSV' })).toHaveAttribute('href', '/accidents/prefectures/13#weekday')
    await town.selectOption('13201')
    await expect(status.locator('a')).toHaveCount(0)
    await expect(status).toContainText('東京都 八王子市 通学路 合同点検 対策箇所図')
    await town.selectOption('13105')
    await expect(status.getByRole('link', { name: /文京区.*通学路以外も含む/ })).toHaveAttribute('href', 'https://www.city.bunkyo.lg.jp/b034/p001117.html')
    await town.selectOption('13101')
    await expect(counts).toContainText('朝60件')
    await expect(status.getByRole('link', { name: /千代田区.*合同点検/ })).toHaveAttribute('href', /city\.chiyoda\.lg\.jp\/.+#page=3$/)
    await expect(picker.getByRole('link', { name: /朝の事故マップ/ })).toHaveAttribute('href', '/accidents?prefecture=13&municipality=13101&participant=pedestrian&time=morning')
    await picker.getByRole('combobox', { name: '事故マップに表示する対象' }).selectOption('bicycle')
    await expect(counts).toContainText('午後155件')
    await picker.getByRole('link', { name: /午後の事故マップ/ }).click()
    await expect(page).toHaveURL(/\/accidents\?prefecture=13&municipality=13101&participant=bicycle&time=afternoon$/)
    await expect(page.getByRole('heading', { name: /千代田区で自転車の事故が(多い|起きた)場所/ })).toBeVisible()
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/accidents$/)
    await expect(page.getByRole('button', { name: '自転車', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('button', { name: /^下校\(/ })).toHaveAttribute('aria-pressed', 'true')
  })

  test('通学路ガイドから長い統計表の該当行を直接開き、見出しと重ならず共有できる', async ({ page }) => {
    await page.goto('/lp/school-route-safety')
    const picker = page.locator('#local-maps')
    await picker.getByRole('combobox', { name: '都道府県', exact: true }).selectOption('01')
    await picker.getByRole('combobox', { name: '市区町村', exact: true }).selectOption('01636')
    await expect(picker.getByRole('status').getByRole('link')).toHaveAttribute('href', /^https:\/\/www\.town\.shimizu\.hokkaido\.jp\//)
    const link = picker.getByRole('link', { name: /清水町の件数/ })
    const path = '/accidents/prefectures/01#weekday-01636'
    await expect(link).toHaveAttribute('href', path)
    await link.click()
    await expect(page).toHaveURL(path)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/accidents\/prefectures\/01$/)
    const town = page.locator('#weekday-01636:target')
    await expect(town).toBeInViewport({ ratio: 0.95 })
    await expect(town.locator('td')).toHaveText(['7', '1', '0', '17', '2', '0'])
    await expect(town.locator('a')).toHaveAttribute('href', '#weekday-01636')
    const heading = page.locator('#weekday-towns thead')
    await expect(heading).toContainText('7〜8時台')
    await expect(heading).toContainText('14〜16時台')
    await expect.poll(async () => {
      const header = await heading.boundingBox()
      const row = await town.boundingBox()
      return !!header && !!row && row.y >= header.y + header.height - 1
    }).toBe(true)
    await page.locator('#weekday').getByRole('link', { name: /朝の事故マップ/ }).click()
    await expect(page).toHaveURL('/accidents?prefecture=01&time=morning')
    await expect(page.locator('#place-list-title')).toBeVisible()
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/accidents$/)
    await page.goBack()
    await expect(page).toHaveURL(path)
    await expect(town).toBeVisible()
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/accidents\/prefectures\/01$/)
  })

  test('市区町村を取得できないときも資料と県全体の地図が使え、再読み込みで復帰する', async ({ page }) => {
    await page.route('**/data/accidents/areas.json', route => route.fulfill({ status: 503 }), { times: 1 })
    await page.goto('/lp/school-route-safety')
    const picker = page.locator('#local-maps')
    await picker.getByRole('combobox', { name: '都道府県', exact: true }).selectOption('12')
    await expect(picker.getByRole('status')).toContainText('銚子市')
    await expect(picker.getByRole('link', { name: /朝の事故マップ/ })).toHaveAttribute('href', '/accidents?prefecture=12&participant=pedestrian&time=morning')
    await picker.getByRole('button', { name: '再読み込み' }).click()
    await picker.getByRole('combobox', { name: '市区町村', exact: true }).selectOption('12202')
    await expect(picker.getByRole('alert')).toHaveCount(0)
    await expect(picker.getByRole('status').getByRole('link')).toContainText('銚子市')
  })

  test('通学路の点検シートはJSなしでも資料を調べて地図と3件の記入欄を印刷できる', async ({ browser, baseURL }) => {
    const page = await browser.newPage({ baseURL, javaScriptEnabled: false })
    try {
      const response = await page.goto('/lp/school-route-safety')
      expect(response?.status()).toBe(200)
      const guide = page.locator('main article')
      await expect(guide.getByRole('combobox')).toHaveCount(0)
      const sources = guide.locator('#school-sources')
      await expect(sources.locator('a[href^="https:"]')).toHaveCount(174)
      await expect(sources.locator('a[href^="/accidents/prefectures/"]')).toHaveCount(47)
      await sources.getByText('関東', { exact: true }).click()
      await expect(sources.getByRole('link', { name: /立川市の登下校/ })).toBeVisible()
      await expect(sources.getByRole('link', { name: '東京都', exact: true })).toHaveAttribute('href', '/accidents/prefectures/13')
      await sources.getByText(/東京都のほかの資料/).click()
      await expect(sources.getByRole('link', { name: /板橋区の/ })).toBeVisible()
      await sources.getByText(/神奈川県のほかの資料/).click()
      await expect(sources.getByRole('link', { name: /横浜市の/ })).toBeVisible()
      await expect(guide.getByRole('img', { name: /架空の通学路/ })).toBeVisible()
      await expect(guide.getByRole('button', { name: /点検シートを印刷/ })).toHaveCount(0)
      const handout = guide.getByRole('link', { name: /点検シートと記入例.*PDF/ })
      await expect(handout).toBeVisible()
      const pdfPath = '/data/lp/school-route-map-worksheet.pdf'
      await expect(handout).toHaveAttribute('href', pdfPath)
      const pdf = await page.request.get(pdfPath)
      expect(pdf.status()).toBe(200)
      expect(pdf.headers()['content-type']).toMatch(/^application\/pdf\b/i)
      await expect(guide.getByRole('checkbox')).toHaveCount(5)
      await expect(guide.locator('table:visible')).toHaveCount(0)
      const progress = guide.locator('#inspection-status')
      await progress.locator('summary').click()
      await expect(progress.locator('tbody tr')).toHaveCount(47)
      await expect(progress.getByRole('link', { name: '神奈川県', exact: true })).toHaveAttribute('href', '/accidents/prefectures/14#school-route')
      await expect(progress.locator('table')).toBeInViewport()
      await page.emulateMedia({ media: 'print' })
      await expect(sources).not.toBeVisible()
      await expect(progress).not.toBeVisible()
      await expect(guide.locator('figure')).not.toBeVisible()
      await expect(guide.locator('svg:visible')).toHaveCount(1)
      await expect(guide.getByRole('checkbox')).toHaveCount(5)
      const paper = guide.getByRole('table', { name: /そこで気づいたこと/ })
      await expect(paper).toBeVisible()
      await expect(paper.locator('tbody tr')).toHaveCount(3)
    } finally {
      await page.close()
    }
  })

  test('ニュースの地域名と地図の市町村が一致し、同名の他県の町に飛ばない', async ({ page }) => {
    const path = '/school-route-news/shimizu-mikage-new-crosswalk-20261207'
    const link = page.getByRole('link', { name: '北海道清水町の交通事故マップを開く' })
    await beforeHydration(page, path, async () => {
      await expect(link).toHaveAttribute('href', '/accidents?prefecture=01&municipality=01636')
      await expect(page.getByRole('complementary', { name: '地域の交通事故統計' })).toContainText('96件')
    })
    await link.click()
    await expect(page).toHaveURL(/\/accidents\?prefecture=01&municipality=01636$/)
    await expect(page.locator('#place-list-title')).toContainText('清水町')
    await expect(page.getByText(/清水町の7年ぶんの事故/)).toContainText('96件')
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/accidents$/)
    await page.goBack()
    await expect(link).toBeVisible()
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(path + '$'))
  })

  test('交通安全の特集から地図を開くと記事に合った条件が選ばれている', async ({ page }) => {
    await page.goto('/safe-magazine/bicycle-commute-accident-ranking-2025')
    const link = page.getByRole('link', { name: '自転車が関わった事故を交通事故マップで調べる' })
    await expect(link).toHaveAttribute('href', '/accidents?participant=bicycle')
    await link.click()
    await expect(page.getByRole('button', { name: '自転車', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#place-list-title')).toContainText('自転車')
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/accidents$/)
  })

  test('記事の長い出典URLとタブレットのメニューが画面幅に収まる', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 820 })
    await page.goto('/school-route-news/shimizu-mikage-new-crosswalk-20261207')
    await expect(page.locator('article a[href^="https://"]').first()).toBeVisible()
    const overflow = () => page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth)
    await expect.poll(overflow).toBeLessThanOrEqual(1)
    await page.setViewportSize({ width: 768, height: 900 })
    await expect(page.locator('nav a[href="/register"]')).toBeInViewport({ ratio: 0.98 })
    await expect.poll(overflow).toBeLessThanOrEqual(1)
  })

  test('ニュースと特集の編集者名から出典の説明と発行元を確認できる', async ({ page }) => {
    for (const [section, slug, editor] of [
      ['school-route-news', 'shimizu-mikage-new-crosswalk-20261207', 'PathGuardian'],
      ['safe-magazine', 'bicycle-commute-accident-ranking-2025', 'SAFE MAGAZINE編集部'],
    ]) {
      await page.goto(`/${section}/${slug}`)
      const target = `/${section}#editor`
      const byline = page.locator('a[rel="author"]')
      await expect(byline).toHaveText(editor)
      await expect(byline).toHaveAttribute('href', target)
      await expect(page.locator('meta[name="author"]')).toHaveAttribute('content', editor)
      await expect(page.locator('link[rel="author"]')).toHaveAttribute('href', new RegExp(target + '$'))
      await byline.click()
      await expect(page).toHaveURL(target)
      const profile = page.locator('#editor:target')
      await expect(profile.getByRole('heading')).toBeInViewport()
      await expect(profile).toContainText(editor)
      await expect(profile).toContainText('出典・参考資料')
      await expect(profile.getByRole('link', { name: 'Globalbunny' })).toHaveAttribute('href', '/globalbunny')
      await expect(profile.locator('a[href="/contact"]')).toBeVisible()
      await expect(page.locator('meta[name="author"]')).toHaveAttribute('content', editor)
      await expect(page.locator('meta[name="creator"]')).toHaveAttribute('content', editor)
      await expect(page.locator('link[rel="author"]')).toHaveAttribute('href', new RegExp(target + '$'))
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp('/' + section + '$'))
    }
  })

  test('ニュースの要約を増やしても古い記事へのリンクを失わない', async ({ page }) => {
    const sitemap = await page.request.get('/sitemap.xml')
    expect(sitemap.status()).toBe(200)
    const expected = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)]
      .map(match => new URL(match[1]).pathname)
      .filter(path => path.startsWith('/school-route-news/'))
      .sort()
    expect(expected.length).toBeGreaterThan(0)
    await page.goto('/school-route-news')
    await expectFirstCover(page, 'school-route-news')
    const stories = page.locator('a[href^="/school-route-news/"]')
    const linked = () => stories.evaluateAll(links => links.map(a => a.getAttribute('href')).sort())
    expect(await linked()).toEqual(expected)
    // 「今週の傾向」の固定記事も全件照合には含め、追加表示の件数からは外す。
    const national = page.locator('section').filter({ has: page.getByRole('heading', { name: '全国のトピック' }) })
    await expect(national).toHaveCount(1)
    const inList = national.locator('a[href^="/school-route-news/"]')
    const count = await inList.count()
    const cards = inList.locator('h3')
    await expect(cards).toHaveCount(Math.min(12, count))
    if (count <= 12) return
    await page.getByRole('button', { name: /件も要約付きで表示/ }).click()
    await expect(cards).toHaveCount(Math.min(24, count))
    expect(await linked()).toEqual(expected)
  })

  test('特集一覧をテーマで絞り込んでから全件に戻せる', async ({ page }) => {
    await page.goto('/safe-magazine')
    await expectFirstCover(page, 'safe-magazine')
    const topics = page.getByRole('group', { name: '特集のテーマ' })
    const articles = page.locator('a[href^="/safe-magazine/"]')
    const count = await articles.count()
    expect(count).toBeGreaterThan(0)
    const topic = topics.getByRole('button').nth(1)
    await topic.click()
    await expect(topic).toHaveAttribute('aria-pressed', 'true')
    await expect(articles.first()).toBeVisible()
    expect(await articles.count()).toBeLessThan(count)
    await topics.getByRole('button', { name: 'すべて' }).click()
    await expect(articles).toHaveCount(count)
  })
})
