/** 画像生成の、きょうの分を使い切ったときの文。画面にそのまま出す。 */
export const IMAGE_DAILY_LIMIT_MESSAGE = "画像の生成は、きょうの分を使い切りました。あしたになると、また使えます。"

/** 画像生成を回数の上限で断られた。message は画面にそのまま出せる。続けて頼んでも断られるので、残りの画像は頼まない。 */
export class ImageLimitError extends Error {}

/**
 * 回数の上限で断られた応答なら、その理由を投げる。
 * 生成 AI の側で断られたときも 429 になるが、中身は利用者むけの文ではない。アプリの上限には Retry-After が付くので、それで見分ける。
 */
export async function throwIfImageLimited(response: Response): Promise<void> {
  if (response.status !== 429 || !response.headers.get("Retry-After")) return
  const body = (await response.clone().json().catch(() => null)) as { error?: unknown } | null
  if (typeof body?.error === "string") throw new ImageLimitError(body.error)
}
