import { expect, it, vi } from 'vitest'
import { createProviderGuard } from '@/lib/provider-guard'

it('rejects excess concurrent work and frees capacity after a failure', async () => {
  const guard = createProviderGuard('test', 1)
  const send = vi.fn(async () => new Response())
  const first = guard(async () => { throw new Error('down') })
  await Promise.all([
    expect(first).rejects.toThrow('down'),
    expect(guard(send)).rejects.toThrow('busy'),
  ])
  expect(send).not.toHaveBeenCalled()
  expect((await guard(send)).ok).toBe(true)
})

it('pauses after five server failures and recovers after cooldown', async () => {
  vi.useFakeTimers()
  try {
    const guard = createProviderGuard('test', 1)
    const send = vi.fn(async () => new Response(null, { status: 503 }))
    for (let i = 0; i < 5; i++) await guard(send)
    await expect(guard(send)).rejects.toThrow('busy')
    expect(send).toHaveBeenCalledTimes(5)
    vi.advanceTimersByTime(15000)
    expect((await guard(async () => new Response())).ok).toBe(true)
  } finally { vi.useRealTimers() }
})
