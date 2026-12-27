import { beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { forwardRef, useImperativeHandle, type ReactNode } from 'react'

import { RouteManager } from '@/components/map/route-manager'
import { RouteComparisonTable } from '@/components/routes/route-comparison-table'
import { mockRoutes, mockPrimaryRoute } from '../fixtures/routes'

const counts = { 'route-1': 1, 'route-2': 3 }
vi.mock('@/hooks/use-route-danger-counts', () => ({
  useRouteDangerCounts: () => ({ counts, isLoading: false }),
}))

vi.mock('@/hooks/use-user-routes', () => ({
  useUserRoutes: vi.fn(() => ({
    routes: mockRoutes,
    primaryRoute: mockPrimaryRoute,
    isLoading: false,
    error: null,
    addRoute: vi.fn(),
    updateRoute: vi.fn(),
    deleteRoute: vi.fn(),
    setPrimaryRoute: vi.fn(),
    refreshRoutes: vi.fn(),
  })),
}))

vi.mock('@/components/ui/use-toast', () => ({
  useToast: vi.fn(() => ({
    toast: vi.fn(),
  })),
}))

vi.mock('react-map-gl/mapbox', () => ({
  default: forwardRef(function MockMap(
    { children }: { children?: ReactNode },
    ref
  ) {
    useImperativeHandle(ref, () => ({
      flyTo: vi.fn(),
      getMap: () => ({
        dragPan: {
          disable: vi.fn(),
          enable: vi.fn(),
        },
      }),
    }))

    return <div data-testid="mock-map">{children}</div>
  }),
  Layer: () => null,
  Source: ({ children }: { children?: ReactNode }) => <>{children}</>,
}))

describe('RouteManager comparison', () => {
  beforeEach(() => sessionStorage.clear())

  it('shows a comparison section after selecting two routes', async () => {
    render(<RouteManager />)

    const compareButtons = screen.getAllByTestId('compare-route-button')
    await userEvent.click(compareButtons[0])
    await userEvent.click(compareButtons[1])

    const comparisonTable = screen.getByTestId('route-comparison-table')
    expect(comparisonTable).toBeInTheDocument()
    expect(within(comparisonTable).getByText('通学路A（主要ルート）')).toBeInTheDocument()
    expect(within(comparisonTable).getByText('通学路B（雨の日用）')).toBeInTheDocument()
    expect(within(comparisonTable).getByText('おすすめ')).toBeInTheDocument()
    expect(comparisonTable).toHaveTextContent('危険箇所の差は2件')
    expect(comparisonTable).toHaveTextContent('所要時間')
    expect(comparisonTable).toHaveTextContent('2025/01/10 17:00')
    expect(comparisonTable).toHaveFocus()
    expect(compareButtons[0]).toHaveAttribute('aria-pressed', 'true')
    expect(compareButtons[1]).toHaveAttribute('aria-pressed', 'true')
  }, 15000)

  it('restores selections for the same tab without stealing focus on return', async () => {
    const first = render(<RouteManager />)
    const buttons = screen.getAllByTestId('compare-route-button')
    await userEvent.click(buttons[1])
    await userEvent.click(buttons[0])
    first.unmount()
    render(<RouteManager />)
    expect(screen.getByTestId('route-comparison-table')).not.toHaveFocus()
    expect(screen.getAllByTestId('compare-route-button')[0]).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getAllByTestId('compare-route-button')[0])
    expect(screen.queryByTestId('route-comparison-table')).not.toBeInTheDocument()
  })
})

describe('RouteComparisonTable', () => {
  const [first, second] = mockRoutes
  it('keeps the danger difference visible when distances and times are unknown, even with a favorite', () => {
    const routes = [first, second].map(route => ({ ...route, distance_meters: null, estimated_time_minutes: null }))
    render(<RouteComparisonTable routes={routes} counts={counts} />)
    expect(screen.queryByText('おすすめ')).not.toBeInTheDocument()
    const table = screen.getByTestId('route-comparison-table')
    expect(table).toHaveTextContent('推薦を保留')
    expect(table).toHaveTextContent('距離・所要時間が未取得')
    expect(table).toHaveTextContent('危険箇所の差は2件')
    expect(table).toHaveTextContent('よく使う道')
    expect(screen.getAllByText('安全性は要確認')).toHaveLength(2)
  })

  it.each([
    ['距離のみ欠損', { distance_meters: null }, counts],
    ['所要時間が無効', { estimated_time_minutes: NaN }, counts],
    ['距離がゼロ', { distance_meters: 0 }, counts],
    ['件数が不明', {}, { 'route-1': 0 }],
    ['条件が拮抗', {}, { 'route-1': 2, 'route-2': 1 }],
    ['全項目が同じ', { distance_meters: second.distance_meters, estimated_time_minutes: second.estimated_time_minutes }, { 'route-1': 0, 'route-2': 0 }],
  ] as const)('%s なら並び順・お気に入りで推薦しない', (_, fields, reportCounts) => {
    render(<RouteComparisonTable routes={[second, { ...first, ...fields }]} counts={reportCounts} />)
    expect(screen.queryByText('おすすめ')).not.toBeInTheDocument()
    expect(screen.getByText('推薦を保留')).toBeInTheDocument()
  })

  it('distinguishes pending, unavailable and zero reports', () => {
    const routes = [first, { ...second, updated_at: 'invalid' }]
    const { rerender } = render(<RouteComparisonTable routes={routes} counts={counts} isLoading />)
    expect(screen.queryByText('おすすめ')).not.toBeInTheDocument()
    expect(screen.getByTestId('route-comparison-table')).toHaveTextContent('集計中')
    rerender(<RouteComparisonTable routes={routes} counts={{ 'route-1': 0 }} />)
    expect(screen.getByTestId('route-comparison-table')).toHaveTextContent('更新日時不明')
    expect(screen.getAllByText('0件')).toHaveLength(1)
    expect(screen.getByTestId('route-comparison-table')).toHaveTextContent('危険箇所の差は不明')
  })
})
