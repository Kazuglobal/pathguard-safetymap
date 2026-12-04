type BoundedJsonObject =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: 400 | 413 }

async function cancelReader(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<void> {
  // A tee can hold cancellation open until its other branch finishes.
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const deadline = new Promise<void>((resolve) => { timer = setTimeout(resolve, 100) })
    await Promise.race([reader.cancel().catch(() => {}), deadline])
  } finally {
    clearTimeout(timer)
  }
}

export async function readBoundedJsonObject(
  source: Pick<Request, "headers" | "body">,
  maxBytes: number,
): Promise<BoundedJsonObject> {
  // Content-Length is only an early exit. The stream itself always enforces the limit.
  if (Number(source.headers.get("content-length")) > maxBytes) {
    return { ok: false, status: 413 }
  }
  const reader = source.body?.getReader()
  if (!reader) return { ok: false, status: 400 }

  const decoder = new TextDecoder("utf-8", { fatal: true })
  let received = 0
  let json = ""
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > maxBytes) {
        await cancelReader(reader)
        return { ok: false, status: 413 }
      }
      json += decoder.decode(value, { stream: true })
    }

    const data: unknown = JSON.parse(json + decoder.decode())
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { ok: false, status: 400 }
    }
    return { ok: true, data: data as Record<string, unknown> }
  } catch {
    await cancelReader(reader)
    return { ok: false, status: 400 }
  } finally {
    reader.releaseLock()
  }
}
