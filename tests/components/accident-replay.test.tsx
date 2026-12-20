import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AccidentReplay from '@/components/accidents/replay'

vi.mock('@/components/map/map-search', () => ({ default: () => null }))
vi.mock('@/components/accidents/replay-map', async () => {
  const { useEffect } = await import('react')
  return { default: function TestMap({ onReady }: { onReady: (v: boolean) => void }) {
    useEffect(() => { onReady(true) }, [onReady])
    return <div>地図の準備完了</div>
  } }
})

const data = {
  status: 'ready', area: { latitude: 35.8623, longitude: 139.9715, radius: 1000 },
  metadata: { years: [2024, 2025], sources: [] },
  points: [{
    id: 'test', latitude: 35.862, longitude: 139.971, kind: 'road',
    hours: Array.from({ length: 24 }, (_, h) => h === 8 ? 3 : h === 16 ? 2 : 0),
  }],
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('accident replay', () => {
  it('starts at the peak, allows manual selection and resumes at the chosen speed', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(Response.json(data))
    render(<AccidentReplay />)
    await screen.findByText('地図の準備完了')
    const button = (name: string | RegExp) => screen.getByRole('button', { name })
    expect(button('8時台、3件')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button('一時停止'))
    fireEvent.click(button('9時台、0件'))
    expect(button('9時台、0件')).toHaveAttribute('aria-pressed', 'true')
    vi.useFakeTimers()
    fireEvent.click(button(/再生速度/))
    fireEvent.click(button('再生'))
    act(() => { vi.advanceTimersByTime(800) })
    expect(button('16時台、2件')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button('全時間帯'))
    expect(button('全時間帯')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('5 件')).toBeInTheDocument()
  })

  it('does not autoplay with reduced motion or retain old counts after a failed request', async () => {
    const media = window.matchMedia('all')
    vi.spyOn(window, 'matchMedia').mockReturnValue({ ...media, matches: true })
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json(data))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    render(<AccidentReplay />)
    expect(await screen.findByText('計 5 件')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '再生' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '500 m' }))
    expect(screen.queryByText('計 5 件')).toBeNull()
    expect(await screen.findByRole('button', { name: '再試行' })).toBeInTheDocument()
  })
})
