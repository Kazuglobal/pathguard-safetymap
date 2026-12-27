import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import mapboxgl from "mapbox-gl"

import MapSearch from "@/components/map/map-search"

const mockFlyTo = vi.fn()
const mockGetCenter = vi.fn(() => ({ lng: 139.75, lat: 35.68 }))
const SEARCH_PLACEHOLDER = "学校・施設・住所を検索..."

vi.mock("@/lib/mapbox-config", () => ({ getMapboxToken: () => "pk.test" }))

afterEach(() => {
  vi.restoreAllMocks()
  mockFlyTo.mockReset()
})

describe("MapSearch", () => {
  it("prefers an address over unrelated POIs when searching by block", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ features: [
        { geometry: { coordinates: [139, 35] }, properties: { name: "別の町一丁目店", feature_type: "poi" } },
        { geometry: { coordinates: [139.9, 35.8] }, properties: { name: "柏市柏1丁目3番", feature_type: "block" } },
      ] }),
    } as Response)
    const pick = vi.fn()
    render(<MapSearch map={null} onPickPlace={pick} />)
    const input = screen.getByPlaceholderText("住所や学校名を入力")
    fireEvent.change(input, { target: { value: "柏市柏一丁目" } })
    fireEvent.submit(input.closest("form")!)
    expect(await screen.findByDisplayValue("柏市柏1丁目3番")).toBeInTheDocument()
    expect(pick).toHaveBeenCalledWith([139.9, 35.8], "柏市柏1丁目3番")
  })

  it("returns a named school to the replay map when the address omits its name", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ features: [{
        geometry: { coordinates: [139.9, 35.8] },
        properties: { name: "第一小学校", full_address: "千葉県柏市", feature_type: "poi" },
      }] }),
    } as Response)
    const pick = vi.fn()
    render(<MapSearch map={null} onPickPlace={pick} />)
    const input = screen.getByPlaceholderText("住所や学校名を入力")
    fireEvent.change(input, { target: { value: "第一小学校" } })
    fireEvent.submit(input.closest("form")!)
    expect(await screen.findByDisplayValue(/第一小学校\s+千葉県柏市/)).toBeInTheDocument()
    expect(pick).toHaveBeenCalledWith([139.9, 35.8], "第一小学校　千葉県柏市")
  })

  it("drops a late answer once the search box is gone", async () => {
    let answer: (response: Response) => void = () => {}
    const fetchMock = vi.spyOn(global, "fetch").mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    const pick = vi.fn()
    const { unmount } = render(<MapSearch map={null} onPickPlace={pick} />)
    const input = screen.getByPlaceholderText("住所や学校名を入力")
    fireEvent.change(input, { target: { value: "第一小学校" } })
    fireEvent.submit(input.closest("form")!)
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    unmount()
    answer({
      ok: true,
      json: async () => ({ features: [{ geometry: { coordinates: [139.9, 35.8] }, properties: { name: "第一小学校", full_address: "千葉県柏市", feature_type: "poi" } }] }),
    } as Response)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(pick).not.toHaveBeenCalled()
  })

  it("closes only the list, not the surrounding dialog, when Escape is pressed on a candidate", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        features: ["第一小学校", "第二小学校"].map((name, at) => ({
          id: name, geometry: { coordinates: [139.9 + at, 35.8] }, properties: { name, full_address: "千葉県柏市", feature_type: "poi" },
        })),
      }),
    } as Response)
    const outside = vi.fn()
    render(<div onKeyDown={outside}><MapSearch map={null} onPickPlace={vi.fn()} /></div>)
    const input = screen.getByPlaceholderText("住所や学校名を入力")
    fireEvent.change(input, { target: { value: "小学校" } })
    const second = await screen.findByRole("button", { name: /第二小学校/ })
    second.focus()
    // 既定の動き(dialog を閉じる)を止めたときは false が返る
    expect(fireEvent.keyDown(second, { key: "Escape" })).toBe(false)
    expect(outside).not.toHaveBeenCalled()
    expect(screen.queryByRole("button", { name: /第二小学校/ })).toBeNull()
    expect(input).toHaveValue("小学校")
    expect(input).toHaveFocus()
  })

  it("accepts custom shell classes so it can render inside the top overlay", () => {
    render(
      <MapSearch
        map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
        className="custom-shell"
        inputClassName="custom-input"
      />,
    )

    expect(screen.getByTestId("map-search-root")).toHaveClass("custom-shell")
    expect(screen.getByPlaceholderText(SEARCH_PLACEHOLDER)).toHaveClass("custom-input")
  })

  it("renders results after search and selects a location", async () => {
    const onSelectLocation = vi.fn()
    const fetchMock = vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: "place.1",
            geometry: { coordinates: [139.75, 35.68] },
            properties: {
              name: "東京都千代田区",
              feature_type: "place",
              full_address: "東京都千代田区",
            },
          },
        ],
      }),
    } as Response)

    render(
      <MapSearch
        map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
        onSelectLocation={onSelectLocation}
      />,
    )

    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), {
      target: { value: "東京" },
    })
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

    expect(await screen.findByText("東京都千代田区")).toBeInTheDocument()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const endpoint = String(fetchMock.mock.calls[0]?.[0])
    const url = new URL(endpoint)
    expect(url.origin + url.pathname).toBe("https://api.mapbox.com/search/searchbox/v1/forward")
    expect(url.searchParams.get("q")).toBe("東京")
    expect(url.searchParams.get("country")).toBe("JP")
    expect(url.searchParams.get("language")).toBe("ja")
    expect(url.searchParams.get("auto_complete")).toBe("true")
    expect(url.searchParams.get("types")).toContain("poi")

    fireEvent.click(screen.getByText("東京都千代田区"))

    expect(mockFlyTo).toHaveBeenCalled()
    expect(onSelectLocation).toHaveBeenCalledWith([139.75, 35.68])
  })

  // 表示範囲の中の学校を先に出す(UIUX改装 項目49)
  it("puts schools inside the visible map area first and marks them", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          { id: "place.1", geometry: { coordinates: [139.75, 35.66] }, properties: { name: "千代田区", full_address: "東京都千代田区", feature_type: "place" } },
          { id: "poi.far", geometry: { coordinates: [135.5, 34.7] }, properties: { name: "遠くの小学校", full_address: "遠くの小学校, 大阪府", feature_type: "poi", poi_category: ["school"] } },
          { id: "poi.near", geometry: { coordinates: [139.76, 35.67] }, properties: { name: "近くの小学校", full_address: "近くの小学校, 東京都", feature_type: "poi" } },
        ],
      }),
    } as Response)
    const getBounds = () => ({ getWest: () => 139.7, getSouth: () => 35.6, getEast: () => 139.8, getNorth: () => 35.7 })

    render(<MapSearch map={{ flyTo: mockFlyTo, getCenter: mockGetCenter, getBounds } as never} />)
    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), { target: { value: "小学校" } })
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

    await screen.findByText(/近くの小学校, 東京都/)
    const items = screen.getAllByRole("listitem").map((item) => item.textContent)
    // 地図の中の学校(名前で学校と分かるものも)が先頭。ほかは検索の結果の順のまま
    expect(items).toEqual(["近くの小学校, 東京都地図の中", "東京都千代田区", "遠くの小学校, 大阪府"])
    // 送信で先頭へ動くので、地図の中の学校へ動く
    expect(mockFlyTo).toHaveBeenCalledWith(expect.objectContaining({ center: [139.76, 35.67] }))
  })

  it("explains how to search again when nothing is found", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true, json: async () => ({ features: [] }) } as Response)

    render(<MapSearch map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never} />)
    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), { target: { value: "ないばしょ" } })
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

    expect(await screen.findByTestId("map-search-empty")).toHaveTextContent("「ないばしょ」に当てはまる場所が見つかりませんでした")
    expect(mockFlyTo).not.toHaveBeenCalled()
  })

  it("says the search failed, instead of blaming the words, when every request fails", async () => {
    vi.spyOn(global, "fetch").mockRejectedValue(new TypeError("Failed to fetch"))

    render(<MapSearch map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never} />)
    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), { target: { value: "〇〇小学校" } })
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

    const message = await screen.findByTestId("map-search-empty")
    expect(message).toHaveTextContent("検索できませんでした")
    expect(message).not.toHaveTextContent("のように入れてみてください")
  })

  it("2つめの候補を選んだあとに検索ボタンや Enter を押しても、先頭の候補に変えない", async () => {
    const feature = (id: number) => ({ id: `poi.${id}`, geometry: { coordinates: [139 + id, 35] }, properties: { name: `第${id}小学校`, full_address: `東京都${id}区`, feature_type: "poi", poi_category: ["school"] } })
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true, json: async () => ({ features: [1, 2, 3].map(feature) }) } as Response)
    const pick = vi.fn()
    render(<MapSearch map={null} onPickPlace={pick} />)
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "小学校" } })
    fireEvent.click(await screen.findByRole("button", { name: /第2小学校/ }))
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)
    expect(pick.mock.calls.map(([center]) => center[0])).toEqual([141, 141])
    // 文字を書きかえたら、新しくさがす
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "小学校 " } })
    fireEvent.click(await screen.findByRole("button", { name: /第1小学校/ }))
    expect(pick.mock.calls.at(-1)![0][0]).toBe(140)
  })

  it("候補が出ているときの Esc は、候補だけを閉じ、入れものの小窓には伝えない", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true, json: async () => ({ features: [{ id: "a", geometry: { coordinates: [140, 35] }, properties: { name: "柏駅", full_address: "千葉県柏市", feature_type: "poi" } }] }) } as Response)
    const outside = vi.fn()
    render(<div onKeyDown={outside}><MapSearch map={null} onPickPlace={vi.fn()} /></div>)
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "柏駅" } })
    await screen.findByRole("button", { name: /千葉県柏市/ })
    // false = 既定の動き(小窓を閉じる)を止めた
    expect(fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" })).toBe(false)
    expect(outside).not.toHaveBeenCalled()
    expect(screen.queryByRole("button", { name: /千葉県柏市/ })).toBeNull()
    expect(screen.getByRole("textbox")).toHaveValue("柏駅")
  })

  it("公開の画面(onPickPlace)では、見つからなくても、打った住所を自分のサーバーに送らない", async () => {
    const request = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true, json: async () => ({ features: [] }) } as Response)
    const search = async (value: string) => {
      fireEvent.change(screen.getByRole("textbox"), { target: { value } })
      fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)
      return screen.findByTestId("map-search-empty")
    }
    render(<MapSearch map={null} onPickPlace={vi.fn()} />)

    expect(await search("ないばしょ1-2-3")).toHaveTextContent("当てはまる場所が見つかりませんでした")
    expect(request.mock.calls.length).toBeGreaterThan(0)
    expect(request.mock.calls.every(([url]) => String(url).startsWith("https://api.mapbox.com/"))).toBe(true)
    // 地図サービスの2つがどちらも失敗したら、言葉のせいにしない
    request.mockRejectedValue(new TypeError("Failed to fetch"))
    await waitFor(async () => expect(await search("ないばしょ4-5-6")).toHaveTextContent("検索できませんでした"))
  })

  it("renders a school icon for school POI results", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: "poi.1",
            geometry: { coordinates: [139.75, 35.68] },
            properties: {
              name: "〇〇小学校",
              full_address: "〇〇小学校, 東京都千代田区",
              feature_type: "poi",
              poi_category: ["school"],
            },
          },
        ],
      }),
    } as Response)

    render(
      <MapSearch
        map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
      />,
    )

    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), {
      target: { value: "〇〇小学校" },
    })
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

    expect(await screen.findByText("〇〇小学校, 東京都千代田区")).toBeInTheDocument()

    const icon = screen
      .getByText("〇〇小学校, 東京都千代田区")
      .closest("li")
      ?.querySelector("svg.text-blue-600")
    expect(icon).toBeInTheDocument()
  })

  it.each([
    ["elementary_school", "〇〇小学校"],
    ["middle_school", "〇〇中学校"],
    ["junior_high_school", "△△中学校"],
    ["high_school", "〇〇高校"],
    ["nursery", "〇〇保育園"],
    ["nursery_school", "〇〇保育所"],
    ["preschool", "〇〇幼稚園"],
    ["vocational_school", "〇〇専門学校"],
    ["special_education_school", "〇〇特別支援学校"],
    ["secondary_school", "〇〇中等教育学校"],
    ["technical_school", "〇〇技術専門学校"],
    ["trade_school", "〇〇職業訓練校"],
  ])(
    "renders a school icon for poi_category %s (%s)",
    async (category, facilityName) => {
      vi.spyOn(global, "fetch").mockResolvedValue({
        ok: true,
        json: async () => ({
          features: [
            {
              id: `poi.${category}`,
              geometry: { coordinates: [139.75, 35.68] },
              properties: {
                name: facilityName,
                full_address: `${facilityName}, 東京都千代田区`,
                feature_type: "poi",
                poi_category: [category],
              },
            },
          ],
        }),
      } as Response)

      render(
        <MapSearch
          map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
        />,
      )

      fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), {
        target: { value: facilityName },
      })
      fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

      expect(await screen.findByText(`${facilityName}, 東京都千代田区`)).toBeInTheDocument()

      const icon = screen
        .getByText(`${facilityName}, 東京都千代田区`)
        .closest("li")
        ?.querySelector("svg.text-blue-600")
      expect(icon).toBeInTheDocument()
    },
  )

  it("does not render a school icon when feature_type is not poi even if poi_category contains a school category", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: "street.1",
            geometry: { coordinates: [139.75, 35.68] },
            properties: {
              name: "千代田区立小学校通り",
              full_address: "千代田区立小学校通り, 東京都",
              feature_type: "street",
              poi_category: ["elementary_school"],
            },
          },
        ],
      }),
    } as Response)

    render(
      <MapSearch
        map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
      />,
    )

    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), {
      target: { value: "小学校通り" },
    })
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

    expect(await screen.findByText("千代田区立小学校通り, 東京都")).toBeInTheDocument()

    const icon = screen
      .getByText("千代田区立小学校通り, 東京都")
      .closest("li")
      ?.querySelector("svg.text-blue-600")
    expect(icon).not.toBeInTheDocument()
  })

  it("renders a school icon when poi_category contains an extended category alongside others", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: "poi.school.2",
            geometry: { coordinates: [139.75, 35.68] },
            properties: {
              name: "〇〇高等学校",
              full_address: "〇〇高等学校, 東京都港区",
              feature_type: "poi",
              poi_category: ["education", "high_school"],
            },
          },
        ],
      }),
    } as Response)

    render(
      <MapSearch
        map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
      />,
    )

    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), {
      target: { value: "〇〇高等学校" },
    })
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

    expect(await screen.findByText("〇〇高等学校, 東京都港区")).toBeInTheDocument()

    const icon = screen
      .getByText("〇〇高等学校, 東京都港区")
      .closest("li")
      ?.querySelector("svg.text-blue-600")
    expect(icon).toBeInTheDocument()
  })

  it("falls back to geocoding when Search Box returns no results", async () => {
    const fetchMock = vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          features: [],
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          features: [
            {
              id: "place.1",
              place_name: "東京都千代田区",
              center: [139.75, 35.68],
            },
          ],
        }),
      } as Response)

    render(
      <MapSearch
        map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
      />,
    )

    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), {
      target: { value: "東京" },
    })
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

    expect(await screen.findByText("東京都千代田区")).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const firstUrl = new URL(String(fetchMock.mock.calls[0]?.[0]))
    expect(firstUrl.origin + firstUrl.pathname).toBe("https://api.mapbox.com/search/searchbox/v1/forward")

    const secondUrl = String(fetchMock.mock.calls[1]?.[0])
    expect(secondUrl).toContain("https://api.mapbox.com/geocoding/v5/mapbox.places/")
    expect(secondUrl).toContain("country=JP")
  })

  it("hides results when an external dismiss signal changes without clearing the query", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: "place.1",
            geometry: { coordinates: [139.75, 35.68] },
            properties: {
              name: "東京都千代田区",
              feature_type: "place",
              full_address: "東京都千代田区",
            },
          },
        ],
      }),
    } as Response)

    const { rerender } = render(
      <MapSearch
        map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
        dismissResultsSignal={0}
      />,
    )

    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), {
      target: { value: "東京" },
    })
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

    expect(await screen.findByText("東京都千代田区")).toBeInTheDocument()

    rerender(
      <MapSearch
        map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
        dismissResultsSignal={1}
      />,
    )

    expect(screen.queryByText("東京都千代田区")).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText(SEARCH_PLACEHOLDER)).toHaveValue("東京")
  })

  it("displays predictive search suggestions on typing without form submission", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: "place.1",
            geometry: { coordinates: [139.75, 35.68] },
            properties: {
              name: "東京都千代田区",
              feature_type: "place",
              full_address: "東京都千代田区",
            },
          },
        ],
      }),
    } as Response)

    render(
      <MapSearch
        map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
      />,
    )

    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), {
      target: { value: "千代田" },
    })

    // Debounce triggers search automatically
    expect(await screen.findByText("東京都千代田区")).toBeInTheDocument()
  })

  it("flies map to top result automatically on form submit", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: "place.1",
            geometry: { coordinates: [139.75, 35.68] },
            properties: {
              name: "東京都千代田区",
              feature_type: "place",
              full_address: "東京都千代田区",
            },
          },
        ],
      }),
    } as Response)

    render(
      <MapSearch
        map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
      />,
    )

    fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), {
      target: { value: "千代田" },
    })
    fireEvent.submit(screen.getByRole("button", { name: "検索する" }).closest("form")!)

    expect(await screen.findByText("東京都千代田区")).toBeInTheDocument()
    expect(mockFlyTo).toHaveBeenCalledWith({
      center: [139.75, 35.68],
      zoom: 15,
      essential: true,
    })
  })

  it("trims access token with trailing newlines or whitespace before fetching", async () => {
    const originalToken = mapboxgl.accessToken
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          {
            id: "place.1",
            geometry: { coordinates: [139.75, 35.68] },
            properties: {
              name: "東京都千代田区",
              full_address: "東京都千代田区",
            },
          },
        ],
      }),
    } as Response)

    mapboxgl.accessToken = "pk.test-token-value \n"

    try {
      render(
        <MapSearch
          map={{ flyTo: mockFlyTo, getCenter: mockGetCenter } as never}
        />,
      )

      fireEvent.change(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), {
        target: { value: "千代田" },
      })

      expect(await screen.findByText("東京都千代田区")).toBeInTheDocument()

      const calledUrl = fetchSpy.mock.calls[0][0] as string
      expect(calledUrl).toContain("access_token=pk.test-token-value")
      expect(calledUrl).not.toContain("%0A")
      expect(calledUrl).not.toContain("\n")
      expect(calledUrl).not.toContain("pk.test-token-value+")
    } finally {
      mapboxgl.accessToken = originalToken
    }
  })
})

