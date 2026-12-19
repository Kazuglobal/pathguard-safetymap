// Isolate-local backpressure. Never retain promises, credentials or bodies across requests.
export function createProviderGuard(name: string, maxInFlight: number) {
  let active = 0
  let failures = 0
  let blockedUntil = 0
  function recordFailure() {
    failures++
    if (failures === 5) {
      blockedUntil = Date.now() + 15_000
      console.warn('[provider] temporarily paused', { name })
    }
  }
  return async (send: () => Promise<Response>) => {
    if (Date.now() < blockedUntil || active >= maxInFlight) {
      throw new Error('Service temporarily busy')
    }
    if (blockedUntil) {
      failures = 0
      blockedUntil = 0
    }
    active++
    try {
      const response = await send()
      if (response.status >= 500) recordFailure()
      else if (!blockedUntil) failures = 0
      return response
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) recordFailure()
      throw error
    } finally {
      active--
    }
  }
}
