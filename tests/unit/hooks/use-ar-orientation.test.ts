/**
 * useAROrientation フックのユニットテスト
 *
 * Issue #39: 依存配列問題
 * - toast ref パターンにより orientation リスナーが不要に再登録されないことを検証
 * - DeviceOrientationEvent のハンドリングを検証
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { renderHook, act } from "@testing-library/react"
import { useAROrientation } from "@/hooks/use-ar-orientation"
import { TILT_STALE_MS } from "@/lib/ar-water-geometry"

const TILT_CHECK_INTERVAL_MS = 250

// toast モック
const toastMock = vi.hoisted(() => {
  const state = { current: vi.fn() }
  const useToast = vi.fn(() => ({ toast: state.current }))
  return { state, useToast }
})
vi.mock("@/components/ui/use-toast", () => ({
  useToast: toastMock.useToast,
}))

// DeviceOrientationEvent のイベントリスナーをキャプチャ
let capturedOrientationHandler: ((event: Event) => void) | null = null
let capturedAbsoluteHandler: ((event: Event) => void) | null = null
function sendReading(reading: Record<string, unknown>, absoluteChannel = false) {
  const type = absoluteChannel ? "deviceorientationabsolute" : "deviceorientation"
  const listener = absoluteChannel ? capturedAbsoluteHandler : capturedOrientationHandler
  act(() => listener?.(Object.assign(new Event(type), { beta: 90, gamma: 0 }, reading)))
}
const mockAddEventListener = vi.fn(
  (type: string, handler: EventListener) => {
    if (type === "deviceorientationabsolute") capturedAbsoluteHandler = handler
    if (type === "deviceorientation") {
      capturedOrientationHandler = handler
    }
  }
)
const mockRemoveEventListener = vi.fn(
  (type: string) => {
    if (type === "deviceorientationabsolute") capturedAbsoluteHandler = null
    if (type === "deviceorientation") {
      capturedOrientationHandler = null
    }
  }
)

describe("useAROrientation", () => {
  const originalAddEventListener = window.addEventListener
  const originalRemoveEventListener = window.removeEventListener

  beforeEach(() => {
    vi.clearAllMocks()
    toastMock.state.current = vi.fn()
    capturedOrientationHandler = null
    capturedAbsoluteHandler = null

    window.addEventListener = mockAddEventListener as typeof window.addEventListener
    window.removeEventListener = mockRemoveEventListener as typeof window.removeEventListener

    // DeviceOrientationEvent が存在する（非 iOS の場合）
    Object.defineProperty(window, "DeviceOrientationEvent", {
      value: class MockDeviceOrientationEvent extends Event {
        alpha: number | null = null
        beta: number | null = null
        gamma: number | null = null
        constructor(type: string, init?: { alpha?: number | null }) {
          super(type)
          this.alpha = init?.alpha ?? null
        }
      },
      writable: true,
      configurable: true,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    window.addEventListener = originalAddEventListener
    window.removeEventListener = originalRemoveEventListener
    vi.restoreAllMocks()
  })

  describe("初期化", () => {
    it("マウント時に deviceorientation リスナーを登録すること", () => {
      renderHook(() => useAROrientation())

      expect(mockAddEventListener).toHaveBeenCalledWith(
        "deviceorientation",
        expect.any(Function)
      )
    })

    it("初期状態が正しいこと", () => {
      const { result } = renderHook(() => useAROrientation())

      expect(result.current.userHeading).toBeNull()
      expect(result.current.orientationPermission).toBe(true)
    })

    it("アンマウント時に deviceorientation リスナーを解除すること", () => {
      const { unmount } = renderHook(() => useAROrientation())

      unmount()

      expect(mockRemoveEventListener).toHaveBeenCalledWith(
        "deviceorientation",
        expect.any(Function)
      )
      expect(capturedAbsoluteHandler).toBeNull()
    })
  })

  describe("方向検出", () => {
    it("北を基準にしていない alpha は使わず、傾きだけ取得する", () => {
      const { result } = renderHook(() => useAROrientation())
      sendReading({ alpha: 90, absolute: false })
      expect(result.current.userHeading).toBeNull()
      expect(result.current.tiltReady).toBe(true)
    })

    it.each([
      [0, 90, 0, 0], [90, 90, 0, 270], [270, 90, 0, 90], [180, 90, 0, 180],
      [270, 0, 90, 0], [90, 0, -90, 0], [300, 90, 15, 45],
    ])("背面カメラの方位を求める alpha=%i beta=%i gamma=%i", (alpha, beta, gamma, heading) => {
      const { result } = renderHook(() => useAROrientation())
      sendReading({ alpha, beta, gamma, absolute: true })
      expect(result.current.userHeading).toBeCloseTo(heading)
    })

    it("絶対方位チャンネルを相対角で上書きせず、途絶したら方位だけ無効にする", () => {
      vi.useFakeTimers()
      const { result } = renderHook(() => useAROrientation())
      sendReading({ alpha: 270, absolute: true }, true)
      expect(result.current.userHeading).toBeCloseTo(90)
      act(() => vi.advanceTimersByTime(2200))
      sendReading({ alpha: 47, absolute: false })
      expect(result.current.userHeading).toBeCloseTo(90)
      act(() => vi.advanceTimersByTime(950))
      expect(result.current.userHeading).toBeNull()
      expect(result.current.tiltReady).toBe(true)
      sendReading({ alpha: 180, absolute: true }, true)
      expect(result.current.userHeading).toBeCloseTo(180)
    })

    it("iOS はコンパス値を優先し、無効な精度を受けたら直ちに無効化する", () => {
      const { result } = renderHook(() => useAROrientation())
      sendReading({ webkitCompassHeading: 72, webkitCompassAccuracy: 8, alpha: 220 })
      expect(result.current.userHeading).toBe(72)
      sendReading({ webkitCompassHeading: 70, webkitCompassAccuracy: -1 })
      expect(result.current.userHeading).toBeNull()
    })

    it("真下・角度欠落・非数のときは向きを推定しない", () => {
      const { result } = renderHook(() => useAROrientation())
      for (const invalid of [{ beta: 0 }, { beta: null }, { alpha: null }, { alpha: NaN }, { gamma: Infinity }]) {
        sendReading({ alpha: 15, absolute: true, ...invalid })
        expect(result.current.userHeading).toBeNull()
      }
    })

    it("北をまたぐ小さな揺れを抑え、短い間隔の最後の向きも反映する", () => {
      vi.useFakeTimers()
      const { result } = renderHook(() => useAROrientation())
      sendReading({ webkitCompassHeading: 359 })
      sendReading({ webkitCompassHeading: 1 })
      act(() => vi.advanceTimersByTime(50))
      const heading = result.current.userHeading!
      expect(heading > 359 || heading < 1).toBe(true)
      sendReading({ webkitCompassHeading: 114 })
      act(() => vi.advanceTimersByTime(50))
      expect(result.current.userHeading).toBe(114)
    })

    it("許可待ちのまま終了したときに遅れてリスナーを作らない", async () => {
      let grant: (response: string) => void
      const requestPermission = vi.fn(() => new Promise<string>(resolve => { grant = resolve }))
      Object.assign(window.DeviceOrientationEvent, { requestPermission })
      const { result, unmount } = renderHook(() => useAROrientation())
      act(() => result.current.retry())
      expect(requestPermission).toHaveBeenCalledWith(true)
      unmount()
      await act(async () => { grant("granted") })
      expect(capturedOrientationHandler).toBeNull()
      expect(capturedAbsoluteHandler).toBeNull()
    })

    it("自動で許可を求められないときはボタンを待ち、許可と方位の到着を区別する", async () => {
      const requestPermission = vi.fn().mockResolvedValue("granted")
      Object.assign(window.DeviceOrientationEvent, { requestPermission })
      const { result } = renderHook(() => useAROrientation())
      expect(requestPermission).not.toHaveBeenCalled()
      expect(result.current.needsPermission).toBe(true)
      await act(async () => result.current.retry())
      expect(result.current.needsPermission).toBe(false)
      expect(result.current.orientationPermission).toBe(true)
      expect(result.current.userHeading).toBeNull()
      sendReading({ webkitCompassHeading: 0, webkitCompassAccuracy: 4 })
      expect(result.current.userHeading).toBe(0)
      sendReading({ webkitCompassHeading: 135, webkitCompassAccuracy: 80 })
      expect(result.current.userHeading).toBeNull()
    })

    it("再試行と停止時に方位と遅延中の更新を破棄する", () => {
      vi.useFakeTimers()
      const { result, rerender } = renderHook((enabled) => useAROrientation({ enabled }), { initialProps: true })
      sendReading({ webkitCompassHeading: 130 })
      sendReading({ webkitCompassHeading: 160 })
      act(() => result.current.retry())
      act(() => vi.advanceTimersByTime(100))
      expect(result.current.userHeading).toBeNull()
      sendReading({ webkitCompassHeading: 260 })
      expect(result.current.userHeading).toBe(260)
      rerender(false)
      expect(result.current.userHeading).toBeNull()
      expect(result.current.orientationPermission).toBe(false)
    })
  })

  describe("リスナー再登録防止 (Issue #39)", () => {
    it("toast 参照が変わっても リスナーが再登録されないこと", () => {
      const { rerender } = renderHook(() => useAROrientation())
      const firstToast = toastMock.state.current

      const initialCallCount = mockAddEventListener.mock.calls.filter(
        (call) => call[0] === "deviceorientation"
      ).length
      expect(initialCallCount).toBe(1)

      // 複数回のリレンダリング
      toastMock.state.current = vi.fn()
      rerender()
      const secondToast = toastMock.state.current

      toastMock.state.current = vi.fn()
      rerender()
      const thirdToast = toastMock.state.current

      toastMock.state.current = vi.fn()
      rerender()
      const fourthToast = toastMock.state.current

      const afterRerenderCount = mockAddEventListener.mock.calls.filter(
        (call) => call[0] === "deviceorientation"
      ).length
      expect(toastMock.useToast.mock.calls.length).toBeGreaterThanOrEqual(4)
      expect(firstToast).not.toBe(secondToast)
      expect(secondToast).not.toBe(thirdToast)
      expect(thirdToast).not.toBe(fourthToast)
      expect(afterRerenderCount).toBe(1)
    })

    it("方向更新後もリスナーが再登録されないこと", () => {
      renderHook(() => useAROrientation())

      const initialCallCount = mockAddEventListener.mock.calls.filter(
        (call) => call[0] === "deviceorientation"
      ).length

      act(() => {
        const event = new Event("deviceorientation") as Event & {
          alpha: number | null
        }
        Object.defineProperty(event, "alpha", { value: 45 })
        capturedOrientationHandler?.(event)
      })

      const afterUpdateCount = mockAddEventListener.mock.calls.filter(
        (call) => call[0] === "deviceorientation"
      ).length
      expect(afterUpdateCount).toBe(initialCallCount)
    })
  })

  describe("retry", () => {
    it("retry でリスナーが再登録されること", () => {
      const { result } = renderHook(() => useAROrientation())

      const initialCallCount = mockAddEventListener.mock.calls.filter(
        (call) => call[0] === "deviceorientation"
      ).length

      act(() => {
        result.current.retry()
      })

      const afterRetryCount = mockAddEventListener.mock.calls.filter(
        (call) => call[0] === "deviceorientation"
      ).length
      expect(afterRetryCount).toBe(initialCallCount + 1)
    })
  })

  describe("DeviceOrientationEvent なし", () => {
    it("DeviceOrientationEvent がない場合 toast を表示すること", () => {
      Object.defineProperty(window, "DeviceOrientationEvent", {
        value: undefined,
        writable: true,
        configurable: true,
      })

      renderHook(() => useAROrientation())

      expect(toastMock.state.current).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "方向検出が利用できません",
        })
      )
    })
  })

  describe("傾き(浸水学習)", () => {
    const fireTilt = (beta: number | null, gamma: number | null) => {
      act(() => {
        const event = new Event("deviceorientation") as Event & { alpha: number | null; beta: number | null; gamma: number | null }
        Object.defineProperty(event, "alpha", { value: 10 })
        Object.defineProperty(event, "beta", { value: beta })
        Object.defineProperty(event, "gamma", { value: gamma })
        capturedOrientationHandler?.(event)
      })
    }

    it("有効な beta / gamma を受け取ったときだけ利用可能にすること", () => {
      const { result } = renderHook(() => useAROrientation())
      expect(result.current.tiltReady).toBe(false)
      expect(result.current.tiltRef.current).toBeNull()

      fireTilt(85, -4)

      expect(result.current.tiltReady).toBe(true)
      expect(result.current.tiltRef.current).toMatchObject({ beta: 85, gamma: -4 })
      expect(typeof result.current.tiltRef.current?.screenAngle).toBe("number")
    })

    it("許可されていても beta / gamma が null なら利用不可にすること", () => {
      const { result } = renderHook(() => useAROrientation())
      fireTilt(null, null)
      expect(result.current.orientationPermission).toBe(true)
      expect(result.current.tiltReady).toBe(false)
      expect(result.current.tiltRef.current).toBeNull()
    })

    it("有効値のあとに無効値を受け取ったら利用不可へ戻すこと", () => {
      const { result } = renderHook(() => useAROrientation())
      fireTilt(85, -4)
      expect(result.current.tiltReady).toBe(true)
      fireTilt(Number.NaN, -4)
      expect(result.current.tiltReady).toBe(false)
      expect(result.current.tiltRef.current).toBeNull()
    })

    it("イベントが来なくなったら期限切れで利用不可にし、新しい有効値で復旧すること", async () => {
      vi.useFakeTimers()
      try {
        const { result } = renderHook(() => useAROrientation())
        fireTilt(85, -4)
        expect(result.current.tiltReady).toBe(true)

        await act(async () => {
          await vi.advanceTimersByTimeAsync(TILT_STALE_MS + TILT_CHECK_INTERVAL_MS + 10)
        })
        expect(result.current.tiltReady).toBe(false)
        expect(result.current.tiltRef.current).toBeNull()

        fireTilt(80, 2)
        expect(result.current.tiltReady).toBe(true)
      } finally {
        vi.useRealTimers()
      }
    })

    it("無効化とアンマウントで傾きをリセットすること", () => {
      const { result, rerender, unmount } = renderHook(({ enabled }) => useAROrientation({ enabled }), {
        initialProps: { enabled: true },
      })
      fireTilt(85, -4)
      expect(result.current.tiltReady).toBe(true)

      rerender({ enabled: false })
      expect(result.current.tiltReady).toBe(false)
      expect(result.current.tiltRef.current).toBeNull()

      unmount()
    })
  })
})
