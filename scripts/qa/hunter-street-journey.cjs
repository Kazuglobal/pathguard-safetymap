/**
 * オフライン版 HunterGame の追加試遊。起動は hunter-photo-journey.cjs から。
 * 全ケースで地図・位置・写真・集計・解析は固定した架空の応答。
 *   node scripts/qa/hunter-photo-journey.cjs street-demo
 *   node scripts/qa/hunter-photo-journey.cjs street-multi
 *   node scripts/qa/hunter-photo-journey.cjs street-empty-portrait-reduce 320 568
 *   node scripts/qa/hunter-photo-journey.cjs street-unavailable 1280 800
 *   node scripts/qa/hunter-photo-journey.cjs street-zero
 */
const assert = require("node:assert/strict")

function configure(fixture, flag) {
  const records = !flag("empty") && !flag("unavailable")
  fixture.accident = {
    hasData: records,
    coverage: flag("unavailable")
      ? null
      : { minYear: 2021, maxYear: 2025, radiusMeters: 300, demo: flag("demo") },
    totalAccidents: records ? 4 : 0,
    riskScore: records ? 10 : 0,
    riskLevel: records ? "low" : "safe",
    riskLabel: records ? "注意" : "安全",
    riskEmoji: records ? "🔵" : "🟢",
    childInvolved: 0,
    peakTimeSlot: null,
    topAccidentType: records ? "出会い頭衝突" : null,
    topAccidentTypes: records ? ["出会い頭衝突", "横断中"] : [],
    kidMessage: "かどの てまえで とまって まわりを みよう。",
  }
  if (flag("multi") && fixture.hazards.length) {
    const corner = fixture.hazards[0]
    // 落下物が先に来ても、周辺の記録が一致する場合は角が先になる。
    fixture.hazards = [
      {
        ...corner, id: "sess-1-1", kind: "falling_object", type: "落ちてくるもの",
        region: { x: 0.7, y: 0.1, w: 0.14, h: 0.2 },
        kidExplanation: "上から ものが おちるかも。", safeAction: "下には 行かないでね。",
      },
      corner,
      {
        ...corner, id: "sess-1-2", kind: "flood_dip", type: "水がたまる道",
        region: { x: 0.6, y: 0.7, w: 0.17, h: 0.18 },
        kidExplanation: "みずの したが 見えないね。", safeAction: "みずに はいらないでね。",
      },
    ]
  }
}

async function run({ page, flag, act, snap, sampleFrames, analyze, sessions }) {
  const stage = page.getByTestId("street-stage")
  const id = (key) => page.getByTestId("street-" + key)
  const tap = (key) => act(id(key))
  const phase = (name) => page.locator('[data-testid="street-stage"][data-phase="' + name + '"]').waitFor()
  const mode = page.getByRole("button", { name: /もしも\s*たいけん/ }).first()
  const blocked = async (key) => assert(
    !(await id(key).isVisible()) || !(await id(key).isEnabled()), key + " must not be available yet",
  )
  await mode.waitFor()
  const stored = () => page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  const before = await stored()
  assert(!before.includes("data:image/"))
  await snap("05-mode")
  await act(mode)
  await phase("approach")
  await stage.getByRole("img", { name: /こどもの めせん/ }).waitFor()
  assert.equal(await id("sound").getAttribute("aria-pressed"), "false")
  await snap("06-approach")
  await tap("photo")
  await id("region").waitFor()
  assert.equal(await stage.getByAltText("AIと しらべた しゃしん").getAttribute("referrerpolicy"), "no-referrer")
  await snap("07-photo")
  await tap("photo")
  await phase("approach")
  const text = () => stage.innerText()
  const start = await text()
  await tap("go")
  await phase("approach")
  await blocked("next")
  assert.notEqual(await text(), start, "going before stopping should provide feedback")
  await snap("08-careful")

  async function solve(directions, capture) {
    await tap("stop")
    await phase("look")
    await blocked("reveal")
    const count = await page.evaluate(() => window.samples.length)
    for (const [i, direction] of directions.entries()) {
      await tap(direction)
      if (i + 1 < directions.length) await blocked("reveal")
      if (capture && !i) {
        await page.waitForTimeout(460) // Capture the settled animation, not just the first frame.
        await snap("09-look")
      }
    }
    await tap("reveal")
    await phase("reveal")
    if (capture) {
      await stage.getByRole("img", { name: /うえから 見た みち/ }).waitFor()
      await snap("10-reveal")
      const beforeRush = await text()
      await tap("rush")
      await phase("reveal")
      await blocked("next")
      assert.notEqual(await text(), beforeRush, "unsafe choice should give a retry cue")
      await snap("11-try-again")
    }
    await tap("decide")
    await phase("learned")
    if (capture) {
      await snap("12-learned")
      console.log("Street rAF:", await sampleFrames(page, count))
    }
  }
  const order = flag("multi")
    ? (flag("empty") || flag("unavailable") ? ["up", "traffic", "down"] : ["traffic", "up", "down"])
    : ["traffic"]
  const directions = (d) => d === "traffic" ? ["left", "right"] : [d]
  await solve(directions(order[0]), true)
  const evidence = id("evidence")
  const [status, title, detail] = flag("demo") ? ["demo", "体験用の架空データ", "実在の場所や事故とは関係ありません"]
    : flag("unavailable") ? ["unknown", "周辺の記録は未確認", "写真の候補だけ"]
    : flag("empty") ? ["none", "半径300m・2021〜2025年・0件", "安全とは限りません"]
    : ["records", "半径300m・2021〜2025年・4件", "再現や予測ではありません"]
  const summary = evidence.locator("summary")
  assert.equal(await evidence.getAttribute("data-status"), status)
  assert((await summary.innerText()).includes(title))
  await act(summary)
  const info = await evidence.innerText()
  for (const note of [detail, "AIには見落としや誤認", "想像の場面"]) assert(info.includes(note), note)
  const sources = evidence.locator('a[href^="https://www.npa.go.jp/"]')
  assert.equal(await sources.count(), status === "records" || status === "none" ? 1 : 0)
  await evidence.scrollIntoViewIfNeeded()
  await snap("12-source")
  await act(summary)
  await tap("replay")
  await phase("approach")
  await blocked("next")
  await snap("13-replay")
  for (const [index, kind] of order.entries()) {
    await solve(directions(kind).reverse(), false)
    if (index > 0) await snap("14-" + kind)
    await tap("next")
    if (index < order.length - 1) await phase("approach")
  }
  await phase("complete")
  await snap("15-complete")
  await tap("finish")
  await mode.waitFor()
  assert.equal(await stored(), before, "street mode must not persist photo, pin, or decisions")
  assert.equal(analyze.length, flag("retry") ? 2 : 1)
  assert.equal(sessions.length, 0, "practice mode must not submit a score")
  assert.equal(await page.evaluate(() => window.gpsAttempts), 0)
}

module.exports = { configure, run }
