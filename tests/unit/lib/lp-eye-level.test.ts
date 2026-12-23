// @vitest-environment node
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

import { LP_META } from "@/lib/lp-content"
import { LP_DAYLIGHT, LP_DISASTER, LP_LENS, LP_MINCHO_TEXTS, LP_PEOPLE, LP_TRY, LP_VIEW } from "@/lib/lp-experience"
import { CAR_WAIT_X, CAR_WIDTH_RATIO, eyeHeightCm, eyeLayout, eyeTransforms, sightLine } from "@/lib/lp-eye-level"

const SCREENS = [[1440, 900], [1920, 1080], [2560, 1080], [1024, 768], [768, 1024], [390, 844], [360, 640], [844, 390]] as const
const root = process.cwd()

describe("しゃがむ体験の位置", () => {
  it.each(SCREENS)("%ix%i で、大人には車の屋根が見え、6歳の高さでは生け垣に隠れる", (width, height) => {
    const layout = eyeLayout(width, height)
    const adult = sightLine(layout, 0)
    const child = sightLine(layout, 1)
    expect(adult.carRoof).toBeLessThan(adult.hedgeTop)
    expect(child.carRoof).toBeGreaterThan(child.hedgeTop)
    // 横方向にも、生け垣の右の端(道の写真の60%)より内側で止まる
    expect(CAR_WAIT_X + CAR_WIDTH_RATIO).toBeLessThan(0.6)
  })

  it.each(SCREENS)("%ix%i で、しゃがんでも道の写真の端が見えない", (width, height) => {
    const layout = eyeLayout(width, height)
    expect(layout.offsetX).toBeLessThanOrEqual(0)
    expect(layout.offsetX + layout.width).toBeGreaterThanOrEqual(width - 0.01)
    expect(layout.offsetY).toBeLessThanOrEqual(0)
    expect(layout.offsetY + layout.height * (1 - 0.045)).toBeGreaterThanOrEqual(height)
    expect(layout.orientation).toBe(width < height ? "tall" : "wide")
  })

  it("目の高さは150cmから105cmへ下がり、範囲の外の値でもはみ出さない", () => {
    expect([eyeHeightCm(0), eyeHeightCm(1), eyeHeightCm(-1), eyeHeightCm(2)]).toEqual([150, 105, 150, 105])
  })

  it("のぞくと生け垣が左へ動き、計算できない値を出さない", () => {
    const layout = eyeLayout(390, 844)
    const x = (lean: number) => Number(/translate3d\((-?[\d.]+)px/.exec(eyeTransforms(layout, { crouch: 1, lean, carX: CAR_WAIT_X, walk: 0 }).hedge)?.[1])
    expect(x(1)).toBeLessThan(x(0))
    expect(JSON.stringify(eyeTransforms(eyeLayout(0, 0), { crouch: 0, lean: 0, carX: 0, walk: 0 }))).not.toMatch(/NaN|Infinity/)
  })
})

describe("紹介HPの体験の素材と文言", () => {
  it("使う写真と動画(横・縦)がそろっている", () => {
    const files = [
      ...["road", "car", "hedge", "umbrella", "family-map", "road-dusk", "road-rain", ...LP_DISASTER.kinds.map((kind) => `road-${kind.key}`)].map((name) => `public/images/lp/six/${name}.webp`),
      ...["crouch", "out", "peek"].flatMap((name) => ["wide", "tall"].map((side) => `public/videos/lp/six/${name}-${side}.mp4`)),
      ...["dusk", "rain"].map((name) => `public/videos/lp/six/${name}.mp4`),
      ...["hedge", "car"].map((name) => `public/images/lp/six/${name}.avif`),
      ...["door-morning", "door-home"].map((name) => `public/images/lp/six/${name}.webp`),
      ...LP_TRY.apps.flatMap(({ key }) => [`public/images/lp/six/try-${key}.webp`, `public/images/lp/six/qr-${key}.svg`]),
      ...LP_PEOPLE.groups.flatMap((group) => group.images.map(({ src }) => `public${src}`)),
      "public/images/lp/six/qr-lp.svg",
      `public${LP_META.ogImage}`,
    ]
    for (const file of files) expect(existsSync(path.join(root, file)), file).toBe(true)
  })

  it("明朝で出す文字が、書体に入れた文字の中にすべてある(増やしたら scripts/lp/subset-mincho.py で作り直す)", () => {
    const glyphs = new Set(readFileSync(path.join(root, "app/lp/fonts/glyphs.txt"), "utf8"))
    const missing = [...new Set(LP_MINCHO_TEXTS.join(""))].filter((char) => char.trim() && !glyphs.has(char))
    expect(missing).toEqual([])
  })

  it("視野の角度は出典(横浜市)と同じで、災害と AR は見本・想像図と断る", () => {
    expect([LP_VIEW.adult.horizontal, LP_VIEW.adult.vertical, LP_VIEW.child.horizontal, LP_VIEW.child.vertical]).toEqual([150, 120, 90, 70])
    expect(LP_VIEW.source.href).toMatch(/^https:\/\/www\.city\.yokohama\.lg\.jp\//)
    expect(LP_DISASTER.note).toContain("実際の被害の予測ではありません")
    expect(LP_LENS.note).toContain("見本")
    expect(LP_DAYLIGHT.scenes.map((scene) => scene.key)).toEqual(["morning", "dusk", "rain"])
  })
})
