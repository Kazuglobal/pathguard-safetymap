import { describe, expect, it } from "vitest"

import { IMAGE_DAILY_LIMIT_MESSAGE, ImageLimitError, throwIfImageLimited } from "@/lib/image-generation-limit"
import { rateLimitedResponse } from "@/lib/upstash-rate-limiter"

const refused = (headers: Record<string, string>, body: BodyInit = JSON.stringify({ error: "きょうの分を使い切りました" })) =>
  new Response(body, { status: 429, headers })

describe("画像生成を回数の上限で断られたか", () => {
  it("上限で断られたら、サーバーの理由をそのまま伝える", async () => {
    const thrown = await throwIfImageLimited(refused({ "Retry-After": "3600" })).catch((error: unknown) => error)
    expect(thrown).toBeInstanceOf(ImageLimitError)
    expect((thrown as Error).message).toBe("きょうの分を使い切りました")
  })

  it("アプリの上限が返す本物の応答を見分け、止まった理由ごとの文を伝える", async () => {
    await expect(throwIfImageLimited(rateLimitedResponse(Date.now() + 60_000, IMAGE_DAILY_LIMIT_MESSAGE))).rejects.toThrow(IMAGE_DAILY_LIMIT_MESSAGE)
    await expect(throwIfImageLimited(rateLimitedResponse())).rejects.toThrow("しばらく後にお試しください")
  })

  it.each([
    ["うまくいったとき", new Response("{}")],
    ["ほかの失敗", new Response(JSON.stringify({ error: "x" }), { status: 500, headers: { "Retry-After": "1" } })],
    ["生成 AI の側で断られたとき(利用者むけの文ではない)", refused({}, JSON.stringify({ error: "quota exceeded for project" }))],
    ["中身が読めないとき", refused({ "Retry-After": "60" }, "<html>")],
  ])("%sは何もせず、あとの処理が中身を読める", async (_name, response) => {
    await expect(throwIfImageLimited(response)).resolves.toBeUndefined()
    await expect(response.text()).resolves.toEqual(expect.any(String))
  })
})
