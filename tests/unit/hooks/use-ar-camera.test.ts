import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useARCamera } from "@/hooks/use-ar-camera"

const original = Object.getOwnPropertyDescriptor(navigator, "mediaDevices")
afterEach(() => {
  if (original) Object.defineProperty(navigator, "mediaDevices", original)
  else Reflect.deleteProperty(navigator, "mediaDevices")
})

function setup() {
  const requests: ((stream: MediaStream) => void)[] = []
  const getUserMedia = () => new Promise<MediaStream>(resolve => requests.push(resolve))
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } })
  const hook = renderHook((enabled) => useARCamera({ enabled }), { initialProps: true })
  const video = document.createElement("video")
  hook.result.current.videoRef.current = video
  const allow = async (i: number, fov?: number) => {
    const stop = vi.fn()
    const track = {
      stop,
      getSettings: () => ({ fieldOfView: fov }),
      getCapabilities: () => ({ fieldOfView: { min: 45, max: 85 } }),
    }
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream
    await act(async () => { requests[i](stream) })
    return { stop, stream }
  }
  return { ...hook, video, allow }
}

describe("useARCamera", () => {
  it("カメラが対応する範囲の中点ではなく、現在の画角を採用する", async () => {
    const { result, allow } = setup()
    await allow(0)
    expect(result.current.estimatedFov).toBeNull()
    act(() => result.current.retry())
    await allow(1, 72)
    expect(result.current.estimatedFov).toBe(72)
  })

  it("終了・無効化後に許可されたカメラを表示せず、その場で停止する", async () => {
    const { result, rerender, unmount, allow } = setup()
    rerender(false)
    expect((await allow(0)).stop).toHaveBeenCalledOnce()
    expect(result.current.isCameraActive).toBe(false)
    rerender(true)
    unmount()
    expect((await allow(1)).stop).toHaveBeenCalledOnce()
  })

  it("前回の取得が遅れても、再試行で開いたカメラを上書きしない", async () => {
    const { result, video, allow } = setup()
    act(() => result.current.retry())
    const current = await allow(1)
    const old = await allow(0)
    expect(old.stop).toHaveBeenCalledOnce()
    expect(current.stop).not.toHaveBeenCalled()
    expect(video.srcObject).toBe(current.stream)
    act(() => result.current.stopCamera())
    expect(current.stop).toHaveBeenCalledOnce()
    expect(video.srcObject).toBeNull()
  })
})
