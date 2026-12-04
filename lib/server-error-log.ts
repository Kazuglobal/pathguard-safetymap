type ErrorDetails = { name?: unknown; message?: unknown; status?: unknown; statusCode?: unknown }

function httpStatus(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599) return value
}

function describeServerError(details: ErrorDetails | null, status: number | undefined) {
  const name = details?.name
  const message = typeof details?.message === "string" ? details.message.slice(0, 512) : ""

  // Provider messages can contain response bodies, credentials or user data.
  // Map them to fixed descriptions instead of logging their contents.
  if (status === 401 || status === 403 || /\b40[13]\b|unauthorized|forbidden|api\s*key|認証/i.test(message)) {
    return { name: "AuthenticationError", message: "Upstream authentication or authorization failed" }
  }
  if (status === 429 || /\b429\b|quota|rate limit|利用枠/i.test(message)) {
    return { name: "RateLimitError", message: "Upstream quota or rate limit reached" }
  }
  if (name === "TimeoutError" || name === "AbortError" || status === 408 || status === 504 || /timed?\s*out|timeout|ETIMEDOUT|時間切れ/i.test(message)) {
    return { name: "TimeoutError", message: "Upstream operation timed out or was aborted" }
  }
  if (name === "SyntaxError" || /parse JSON|did not contain text output/i.test(message)) {
    return { name: "ResponseError", message: "Upstream response was invalid" }
  }
  if (/fetch failed|network|ECONN/i.test(message)) {
    return { name: "NetworkError", message: "Upstream network request failed" }
  }
  return { name: "OperationError", message: "Server operation failed" }
}

export function logServerError(operation: string, error: unknown) {
  const details = typeof error === "object" && error !== null ? error as ErrorDetails : null
  const status = httpStatus(details?.status) ?? httpStatus(details?.statusCode)
  const description = describeServerError(details, status)
  console.error(operation, status === undefined ? description : { ...description, status })
}
