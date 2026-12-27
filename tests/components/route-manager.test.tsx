/**
 * TDD Component Tests: RouteManager Component
 *
 * RED Phase: These tests should FAIL because the component doesn't exist yet
 *
 * Target: components/map/route-manager.tsx
 * Phase: 2.1 School Route Management
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { forwardRef, useImperativeHandle, type ReactNode } from 'react'
import { RouteManager, pruneComparisonRouteIds } from '@/components/map/route-manager'
import {
  mockRoutes,
  mockEmptyRoutes,
  mockSingleRoute,
  mockPrimaryRoute,
  mockCreateRouteInput,
} from '../fixtures/routes'

// Mock useUserRoutes hook
//
// IMPORTANT: `routes` must stay referentially stable across calls. RouteManager's
// `filteredRoutes` useMemo depends on it, and a downstream effect calls
// `setComparisonRouteIds(prev => prev.filter(...))`, which always returns a *new*
// array even when nothing was removed. A fresh `routes: []` literal on every call
// (as a factory like `vi.fn(() => ({...}))` produces) makes that effect re-fire on
// every render forever, hanging the test in an infinite re-render loop until the
// process OOMs. Reuse the shared `mockEmptyRoutes` reference instead of `[]`.
vi.mock('@/hooks/use-user-routes', () => ({
  useUserRoutes: vi.fn(() => ({
    routes: mockEmptyRoutes,
    primaryRoute: null,
    isLoading: false,
    error: null,
    addRoute: vi.fn(),
    updateRoute: vi.fn(),
    deleteRoute: vi.fn(),
    setPrimaryRoute: vi.fn(),
    refreshRoutes: vi.fn(),
  })),
}))

// Mock toast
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

describe('RouteManager Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('comparison route pruning', () => {
    it('keeps the same route id array reference when no ids are removed', () => {
      const previousRouteIds = ['route-1', 'route-2']

      const result = pruneComparisonRouteIds(previousRouteIds, mockRoutes)

      expect(result).toBe(previousRouteIds)
    })

    it('returns a filtered route id array when hidden routes are removed', () => {
      const previousRouteIds = ['route-1', 'missing-route']

      const result = pruneComparisonRouteIds(previousRouteIds, mockRoutes)

      expect(result).toEqual(['route-1'])
      expect(result).not.toBe(previousRouteIds)
    })
  })

  describe('Rendering', () => {
    it('renders route manager container', async () => {
      render(<RouteManager />)

      expect(screen.getByTestId('route-manager')).toBeInTheDocument()
    })

    it('shows loading state while fetching routes', async () => {
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: [],
        primaryRoute: null,
        isLoading: true,
        error: null,
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })

      render(<RouteManager />)

      expect(screen.getByTestId('route-manager-loading')).toBeInTheDocument()
    })

    it('shows empty state when no routes exist', async () => {
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: mockEmptyRoutes,
        primaryRoute: null,
        isLoading: false,
        error: null,
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })

      render(<RouteManager />)

      expect(screen.getByTestId('route-manager-empty')).toBeInTheDocument()
    })

    it('renders route list when routes exist', async () => {
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: mockRoutes,
        primaryRoute: mockPrimaryRoute,
        isLoading: false,
        error: null,
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })

      render(<RouteManager />)

      expect(screen.getByTestId('route-list')).toBeInTheDocument()
      expect(screen.getAllByTestId('route-card')).toHaveLength(3)
    })

    it('shows add route button', async () => {
      render(<RouteManager />)

      expect(screen.getByTestId('add-route-button')).toBeInTheDocument()
    })
  })

  describe('Route Display', () => {
    beforeEach(async () => {
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: mockRoutes,
        primaryRoute: mockPrimaryRoute,
        isLoading: false,
        error: null,
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })
    })

    it('displays route names', async () => {
      render(<RouteManager />)

      const routeNames = screen.getAllByTestId('route-name')
      expect(routeNames[0]).toHaveTextContent('通学路A（主要ルート）')
    })

    it('shows primary badge on primary route', async () => {
      render(<RouteManager />)

      expect(screen.getByTestId('primary-badge')).toBeInTheDocument()
    })

    it('displays route distance', async () => {
      render(<RouteManager />)

      const distances = screen.getAllByTestId('route-distance')
      expect(distances.length).toBeGreaterThan(0)
    })

    it('displays estimated time', async () => {
      render(<RouteManager />)

      const times = screen.getAllByTestId('route-time')
      expect(times.length).toBeGreaterThan(0)
    })
  })

  describe('Route Selection', () => {
    beforeEach(async () => {
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: mockRoutes,
        primaryRoute: mockPrimaryRoute,
        isLoading: false,
        error: null,
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })
    })

    it('highlights selected route', async () => {
      const onRouteSelect = vi.fn()
      render(<RouteManager onRouteSelect={onRouteSelect} />)

      const routeCards = screen.getAllByTestId('route-card')
      await userEvent.click(routeCards[0])

      await waitFor(() => {
        expect(routeCards[0]).toHaveClass('selected')
      })
    })

    it('calls onRouteSelect when route is clicked', async () => {
      const onRouteSelect = vi.fn()
      render(<RouteManager onRouteSelect={onRouteSelect} />)

      const routeCards = screen.getAllByTestId('route-card')
      await userEvent.click(routeCards[0])

      expect(onRouteSelect).toHaveBeenCalledTimes(1)
      expect(onRouteSelect).toHaveBeenCalledWith(mockRoutes[0])
    })
  })

  describe('Adding Routes', () => {
    it('opens route creation mode when add button clicked', async () => {
      render(<RouteManager />)

      await userEvent.click(screen.getByTestId('add-route-button'))

      expect(screen.getByTestId('route-creation-panel')).toBeInTheDocument()
    })

    it('shows instructions for route creation', async () => {
      render(<RouteManager />)

      await userEvent.click(screen.getByTestId('add-route-button'))

      // Default mode is auto-route
      expect(
        screen.getByText(/住所検索または地図タップで開始地点と終了地点を決めると、自動で通学路を作成できます/i)
      ).toBeInTheDocument()
    })

    it('allows creating a route from searched addresses and saves the address labels', async () => {
      const mockAddRoute = vi.fn().mockResolvedValue(true)
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      fetchMock
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              id: 'school',
              place_name: '東京都千代田区立テスト小学校',
              center: [139.75, 35.68],
            },
          ],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [
            {
              id: 'home',
              place_name: '東京都千代田区テスト1-2-3',
              center: [139.76, 35.69],
            },
          ],
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            routes: [
              {
                distance: 815.2,
                duration: 612,
                geometry: {
                  coordinates: [
                    [139.75, 35.68],
                    [139.755, 35.685],
                    [139.76, 35.69],
                  ],
                },
              },
            ],
          }),
        })

      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: [],
        primaryRoute: null,
        isLoading: false,
        error: null,
        addRoute: mockAddRoute,
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })

      render(<RouteManager />)

      await userEvent.click(screen.getByTestId('add-route-button'))
      expect(screen.getByTestId('route-name-input')).toBeDisabled()
      expect(screen.getByTestId('save-route-button')).toBeDisabled()
      expect(screen.getByTestId('route-progress')).toHaveTextContent('開始地点')

      const searchInput = screen.getByPlaceholderText('学校名や住所を検索')

      await userEvent.type(searchInput, 'テスト小学校')
      fireEvent.submit(searchInput.closest('form')!)
      await userEvent.click(await screen.findByText('東京都千代田区立テスト小学校'))

      await userEvent.clear(searchInput)
      await userEvent.type(searchInput, 'テスト1-2-3')
      fireEvent.submit(searchInput.closest('form')!)
      await userEvent.click(await screen.findByText('東京都千代田区テスト1-2-3'))

      expect(screen.getByTestId('route-start-summary')).toHaveTextContent('東京都千代田区立テスト小学校')
      expect(screen.getByTestId('route-end-summary')).toHaveTextContent('東京都千代田区テスト1-2-3')

      const review = screen.getByTestId('route-line-confirm')
      const name = screen.getByTestId('route-name-input')
      expect(screen.getByRole('img', { name: '入力した通学路の線' })).toBeInTheDocument()
      expect(screen.getByTestId('route-map-container').compareDocumentPosition(review)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      expect(review.compareDocumentPosition(name)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      expect(screen.getByTestId('route-progress')).toHaveTextContent('線を確認')
      await userEvent.click(review)
      expect(screen.getByTestId('route-progress')).toHaveTextContent('ルート名を入力')
      await userEvent.type(name, '見守りルート')
      await userEvent.click(screen.getByTestId('save-route-button'))

      await waitFor(() => {
        expect(mockAddRoute).toHaveBeenCalledWith(
          expect.objectContaining({
            distance_meters: 815,
            estimated_time_minutes: 11,
            start_address: '東京都千代田区立テスト小学校',
            end_address: '東京都千代田区テスト1-2-3',
          })
        )
      })
    })

    it('invalidates line confirmation after a point is changed or undone', async () => {
      render(<RouteManager />)
      await userEvent.click(screen.getByTestId('add-route-button'))
      await userEvent.click(screen.getByTestId('click-mode-button'))
      for (const lat of ['35.68', '35.69']) {
        fireEvent.change(screen.getByTestId('route-point-lat-input'), { target: { value: lat } })
        fireEvent.change(screen.getByTestId('route-point-lng-input'), { target: { value: '139.7' } })
        await userEvent.click(screen.getByTestId('add-point-button'))
      }
      await userEvent.click(screen.getByTestId('route-line-confirm'))
      await userEvent.type(screen.getByTestId('route-name-input'), 'テスト通学路')
      expect(screen.getByTestId('save-route-button')).toBeEnabled()
      await userEvent.click(screen.getByTestId('undo-point-button'))
      expect(screen.getByTestId('route-line-confirm')).not.toBeChecked()
      expect(screen.getByTestId('route-name-input')).toHaveValue('テスト通学路')
      expect(screen.getByTestId('save-route-button')).toBeDisabled()
    })

    it('calls addRoute when save is clicked', async () => {
      const mockAddRoute = vi.fn().mockResolvedValue(true)
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: [],
        primaryRoute: null,
        isLoading: false,
        error: null,
        addRoute: mockAddRoute,
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })

      render(<RouteManager />)

      await userEvent.click(screen.getByTestId('add-route-button'))
      await userEvent.click(screen.getByTestId('click-mode-button'))

      const latInput = screen.getByTestId('route-point-lat-input')
      const lngInput = screen.getByTestId('route-point-lng-input')
      const addPointButton = screen.getByTestId('add-point-button')

      await userEvent.type(latInput, '35.6895')
      await userEvent.type(lngInput, '139.6917')
      await userEvent.click(addPointButton)

      await userEvent.type(latInput, '35.6900')
      await userEvent.type(lngInput, '139.7000')
      await userEvent.click(addPointButton)

      await userEvent.click(screen.getByTestId('route-line-confirm'))
      await userEvent.type(screen.getByTestId('route-name-input'), 'テスト通学路')
      await userEvent.click(screen.getByTestId('save-route-button'))

      await waitFor(() => {
        expect(mockAddRoute).toHaveBeenCalled()
      })
    })

    it('exits creation mode when cancel clicked', async () => {
      render(<RouteManager />)

      await userEvent.click(screen.getByTestId('add-route-button'))
      expect(screen.getByTestId('route-creation-panel')).toBeInTheDocument()

      await userEvent.click(screen.getByTestId('cancel-route-button'))

      expect(screen.queryByTestId('route-creation-panel')).not.toBeInTheDocument()
    })
  })

  describe('Editing Routes', () => {
    beforeEach(async () => {
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: mockRoutes,
        primaryRoute: mockPrimaryRoute,
        isLoading: false,
        error: null,
        addRoute: vi.fn(),
        updateRoute: vi.fn().mockResolvedValue(true),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })
    })

    it('shows edit button on route card', async () => {
      render(<RouteManager />)

      const editButtons = screen.getAllByTestId('edit-route-button')
      expect(editButtons.length).toBeGreaterThan(0)
    })

    it('opens edit mode when edit clicked', async () => {
      render(<RouteManager />)

      const editButtons = screen.getAllByTestId('edit-route-button')
      await userEvent.click(editButtons[0])

      expect(screen.getByTestId('route-edit-panel')).toBeInTheDocument()
    })

    it('calls updateRoute when save is clicked in edit mode', async () => {
      const mockUpdateRoute = vi.fn().mockResolvedValue(true)
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: mockRoutes,
        primaryRoute: mockPrimaryRoute,
        isLoading: false,
        error: null,
        addRoute: vi.fn(),
        updateRoute: mockUpdateRoute,
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })

      render(<RouteManager />)

      const editButtons = screen.getAllByTestId('edit-route-button')
      await userEvent.click(editButtons[0])

      const nameInput = screen.getByTestId('route-name-input')
      await userEvent.clear(nameInput)
      await userEvent.type(nameInput, '更新した通学路')

      await userEvent.click(screen.getByTestId('save-route-button'))

      await waitFor(() => {
        expect(mockUpdateRoute).toHaveBeenCalledWith(
          mockRoutes[0].id,
          expect.objectContaining({ name: '更新した通学路' })
        )
      })
    })
  })

  describe('Deleting Routes', () => {
    beforeEach(async () => {
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: mockRoutes,
        primaryRoute: mockPrimaryRoute,
        isLoading: false,
        error: null,
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: vi.fn().mockResolvedValue(true),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })
    })

    it('shows delete button on route card', async () => {
      render(<RouteManager />)

      const deleteButtons = screen.getAllByTestId('delete-route-button')
      expect(deleteButtons.length).toBeGreaterThan(0)
    })

    it('shows confirmation dialog when delete clicked', async () => {
      render(<RouteManager />)

      const deleteButtons = screen.getAllByTestId('delete-route-button')
      await userEvent.click(deleteButtons[0])

      expect(screen.getByTestId('delete-confirmation-dialog')).toBeInTheDocument()
    })

    it('calls deleteRoute when confirmed', async () => {
      const mockDeleteRoute = vi.fn().mockResolvedValue(true)
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: mockRoutes,
        primaryRoute: mockPrimaryRoute,
        isLoading: false,
        error: null,
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: mockDeleteRoute,
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })

      render(<RouteManager />)

      const deleteButtons = screen.getAllByTestId('delete-route-button')
      await userEvent.click(deleteButtons[1]) // Delete second route (not primary)

      await userEvent.click(screen.getByTestId('confirm-delete-button'))

      await waitFor(() => {
        expect(mockDeleteRoute).toHaveBeenCalledWith(mockRoutes[1].id)
      })
    })

    it('closes dialog when cancel clicked', async () => {
      render(<RouteManager />)

      const deleteButtons = screen.getAllByTestId('delete-route-button')
      await userEvent.click(deleteButtons[0])

      expect(screen.getByTestId('delete-confirmation-dialog')).toBeInTheDocument()

      await userEvent.click(screen.getByTestId('cancel-delete-button'))

      expect(screen.queryByTestId('delete-confirmation-dialog')).not.toBeInTheDocument()
    })
  })

  describe('Error Handling', () => {
    it('shows error message when error occurs', async () => {
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: [],
        primaryRoute: null,
        isLoading: false,
        error: '通学路の取得に失敗しました',
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })

      render(<RouteManager />)

      expect(screen.getByTestId('route-manager-error')).toBeInTheDocument()
      expect(screen.getByText(/通学路の取得に失敗しました/)).toBeInTheDocument()
    })

    it('calls refreshRoutes when retry clicked', async () => {
      const mockRefresh = vi.fn()
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: [],
        primaryRoute: null,
        isLoading: false,
        error: '通学路の取得に失敗しました',
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: mockRefresh,
      })

      render(<RouteManager />)

      await userEvent.click(screen.getByTestId('retry-button'))

      expect(mockRefresh).toHaveBeenCalled()
    })
  })

  describe('Map Integration', () => {
    beforeEach(async () => {
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: [],
        primaryRoute: null,
        isLoading: false,
        error: null,
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })
    })

    it('renders map container', async () => {
      render(<RouteManager />)

      expect(screen.getByTestId('route-map-container')).toBeInTheDocument()
    })

    it('shows undo point button in creation mode', async () => {
      render(<RouteManager />)

      await userEvent.click(screen.getByTestId('add-route-button'))

      expect(screen.getByTestId('undo-point-button')).toBeInTheDocument()
    })
  })

  describe('Validation', () => {
    beforeEach(async () => {
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      vi.mocked(useUserRoutes).mockReturnValue({
        routes: [],
        primaryRoute: null,
        isLoading: false,
        error: null,
        addRoute: vi.fn(),
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      })
    })

    it('explains incomplete routes before save, including two identical points', async () => {
      render(<RouteManager />)
      await userEvent.click(screen.getByTestId('add-route-button'))
      expect(screen.getByTestId('route-progress')).toHaveTextContent('開始地点')
      expect(screen.getByTestId('save-route-button')).toBeDisabled()
      await userEvent.click(screen.getByTestId('click-mode-button'))
      for (let i = 0; i < 2; i++) {
        fireEvent.change(screen.getByTestId('route-point-lat-input'), { target: { value: '35' } })
        fireEvent.change(screen.getByTestId('route-point-lng-input'), { target: { value: '139' } })
        await userEvent.click(screen.getByTestId('add-point-button'))
      }
      expect(screen.getByTestId('route-progress')).toHaveTextContent('別の場所')
      expect(screen.getByTestId('save-route-button')).toBeDisabled()
    })

    it('shows error from hook when addRoute fails', async () => {
      let hookError: string | null = null
      const mockAddRoute = vi.fn().mockImplementation(async () => {
        hookError = 'ルートには2つ以上のポイントが必要です'
        return false
      })
      const { useUserRoutes } = await import('@/hooks/use-user-routes')
      // `error: hookError` must stay dynamic (it's mutated after addRoute rejects),
      // so this needs mockImplementation rather than mockReturnValue - but `routes`
      // must still be the shared stable reference, not a fresh `[]` per call. See
      // the note on the default useUserRoutes mock above for why that matters.
      vi.mocked(useUserRoutes).mockImplementation(() => ({
        routes: mockEmptyRoutes,
        primaryRoute: null,
        isLoading: false,
        error: hookError,
        addRoute: mockAddRoute,
        updateRoute: vi.fn(),
        deleteRoute: vi.fn(),
        setPrimaryRoute: vi.fn(),
        refreshRoutes: vi.fn(),
      }))

      const { rerender } = render(<RouteManager />)

      await userEvent.click(screen.getByTestId('add-route-button'))
      await userEvent.click(screen.getByTestId('click-mode-button'))

      const latInput = screen.getByTestId('route-point-lat-input')
      const lngInput = screen.getByTestId('route-point-lng-input')
      const addPointButton = screen.getByTestId('add-point-button')

      await userEvent.type(latInput, '35.6895')
      await userEvent.type(lngInput, '139.6917')
      await userEvent.click(addPointButton)

      await userEvent.type(latInput, '35.6900')
      await userEvent.type(lngInput, '139.7000')
      await userEvent.click(addPointButton)

      await userEvent.click(screen.getByTestId('route-line-confirm'))
      await userEvent.type(screen.getByTestId('route-name-input'), 'テスト通学路')
      await userEvent.click(screen.getByTestId('save-route-button'))

      // Rerender to reflect the updated error state
      rerender(<RouteManager />)

      // Error from hook should be displayed
      expect(screen.getByText('ルートには2つ以上のポイントが必要です')).toBeInTheDocument()
    })
  })
})
