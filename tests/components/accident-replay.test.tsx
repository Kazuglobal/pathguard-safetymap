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
  metadata: { version: 'v1', years: [2024, 2025], sources: [] },
  points: [{
    id: 'test', latitude: 35.862, longitude: 139.971, kind: 'road',
    hours: Array.from({ length: 24 }, (_, h) => h === 8 ? 3 : h === 16 ? 2 : 0),
    pedestrian: Array.from({ length: 24 }, (_, h) => h === 8 ? 2 : 0),
    bicycle: Array(24).fill(0),
  }],
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const withStops = {
  ...data,
  points: [...data.points, ...[1, 2].map(n => ({
    ...data.points[0], kind: 'intersection', id: 'stop' + n, latitude: 35.862 - n * 0.001,
    hours: Array.from({ length: 24 }, (_, h) => h === 8 ? n : 0),
    pedestrian: Array.from({ length: 24 }, (_, h) => h === 8 ? n : 0),
  }))],
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('accident replay', () => {
  it('runs a six-scene guide, then returns to all hours without changing the search', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(Response.json(withStops))
    render(<AccidentReplay />)
    await screen.findByText('計 8 件')
    await screen.findByText('地図の準備完了')
    vi.useFakeTimers()
    fireEvent.click(button('30秒で見る'))
    for (let n = 1; n <= 6; n++) {
      expect(screen.getByText(new RegExp('30秒ガイド.*' + n + ' / 6'))).toBeInTheDocument()
      act(() => { vi.advanceTimersByTime(5000) })
    }
    expect(screen.queryByText(/30秒ガイド/)).toBeNull()
    expect(button('全時間帯')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('計 8 件')).toBeInTheDocument()
  })

  it('plays even empty hours in chronological mode and exposes a simpler child view', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(Response.json(data))
    render(<AccidentReplay />)
    await screen.findByText('計 5 件')
    await screen.findByText('地図の準備完了')
    vi.useFakeTimers()
    fireEvent.click(button('朝6時から24時間を再生'))
    expect(button('6時台、0件')).toHaveAttribute('aria-pressed', 'true')
    act(() => { vi.advanceTimersByTime(1100) })
    expect(button('7時台、0件')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button('こどもモード'))
    expect(button('わたりかたを みる')).toBeInTheDocument()
    expect(button(/いき、7〜9時/)).toBeInTheDocument()
  })

  it('starts at the peak, allows manual selection and resumes at the chosen speed', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(Response.json(data))
    render(<AccidentReplay />)
    await screen.findByText('地図の準備完了')
    fireEvent.click(await screen.findByRole('button', { name: '一時停止' }))
    expect(button('8時台、3件')).toHaveAttribute('aria-pressed', 'true')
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

  it('compares commute periods within the participant filter and recovers from empty selections', async () => {
    const request = vi.spyOn(global, 'fetch').mockResolvedValue(Response.json(data))
    render(<AccidentReplay />)
    await screen.findByText('計 5 件')
    fireEvent.click(button('歩行者'))
    expect(button('登校、7〜9時、2件')).toBeInTheDocument()
    fireEvent.click(button('下校、14〜17時、0件'))
    expect(button('地点を巡る')).toBeDisabled()
    fireEvent.click(button('全時間帯に戻す'))
    expect(button('全時間帯')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button('自転車'))
    fireEvent.click(button('すべてに戻す'))
    expect(button('下校、14〜17時、2件')).toBeInTheDocument()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('guides through matching locations, pauses on manual changes and ends on the last stop', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(Response.json(withStops))
    render(<AccidentReplay />)
    await screen.findByText('地図の準備完了')
    await screen.findByText('計 8 件')
    fireEvent.click(button('歩行者'))
    fireEvent.click(button('登校、7〜9時、5件'))
    vi.useFakeTimers()
    fireEvent.click(button('地点を巡る'))
    const details = () => screen.getByRole('link', { name: /地点の詳細/ }).getAttribute('href')
    expect(details()).toContain('/test?version=v1&participant=pedestrian&time=morning')
    act(() => { vi.advanceTimersByTime(5000) })
    expect(details()).toContain('/stop2?')
    fireEvent.click(button('前の地点'))
    act(() => { vi.advanceTimersByTime(6000) })
    expect(details()).toContain('/test?')
    fireEvent.click(button('次の地点'))
    fireEvent.click(button('地点ガイドを再生'))
    act(() => { vi.advanceTimersByTime(5000) })
    expect(details()).toContain('/stop1?')
    expect(button('最初の地点から再生')).toBeInTheDocument()
    fireEvent.click(button('地点ガイドを閉じる'))
    expect(button('登校、7〜9時、5件')).toHaveAttribute('aria-pressed', 'true')
    expect(button('地点を巡る')).toHaveFocus()
  })

  it('retries a transient failure and respects reduced motion in both players', async () => {
    const media = window.matchMedia('all')
    vi.spyOn(window, 'matchMedia').mockReturnValue({ ...media, matches: true })
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json(withStops))
    render(<AccidentReplay />)
    await screen.findByText('計 8 件', {}, { timeout: 3000 })
    expect(button('再生')).toBeInTheDocument()
    fireEvent.click(button('地点を巡る'))
    expect(button('地点ガイドを再生')).toBeInTheDocument()
  })

  it('clears old counts when a new radius fails to load twice', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json(data))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    render(<AccidentReplay />)
    expect(await screen.findByText('計 5 件')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '500 m' }))
    expect(screen.queryByText('計 5 件')).toBeNull()
    expect(await screen.findByRole('button', { name: '再試行' }, { timeout: 3000 })).toBeInTheDocument()
  })
})
