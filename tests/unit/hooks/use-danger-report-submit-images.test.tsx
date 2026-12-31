import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useDangerReportSubmit } from '@/hooks/use-danger-report-submit'

vi.mock('@/lib/map/reverse-geocode', () => ({ reverseGeocodeLocation: async () => ({ prefecture: null, city: null }) }))
const original = '/api/media/private/danger-reports/owner/report/original.webp'
const processed = '/api/media/private/danger-reports/owner/report/processed.webp'

describe('processed report attachments', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each([true, false])('keeps processed uploads in the submitted preview (has original: %s)', async (hasOriginal) => {
    const setSubmittedReport = vi.fn()
    const uploads: string[] = []
    const fetchMock = vi.fn(async (url: string, options: RequestInit) => {
      if (url === '/api/reports') return new Response(JSON.stringify({ report: { id: 'report', title: '交差点', image_url: null, processed_image_urls: [] } }))
      if (url === '/api/image/process') {
        const form = options.body as FormData
        const imageType = String(form.get('imageType'))
        uploads.push(imageType)
        expect(form.get('file')).toBeInstanceOf(File)
        // フォームで端末ぼかしを通した写真だけを送る印(UIUX改装 項目57)
        expect(form.get('masked')).toBe('1')
        return new Response(JSON.stringify(imageType === 'original' ? { imageUrl: original } : { processedImageUrl: processed, updatedUrls: [processed] }))
      }
      return new Response('{}')
    })
    vi.stubGlobal('fetch', fetchMock)
    try {
      const { result } = renderHook(() => useDangerReportSubmit({
        supabase: { auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) } },
        selectedLocation: [139.7, 35.6], selectedUserRoute: null, toast: vi.fn(), setSubmittedReport,
      }))
      const response = await result.current({
        title: '交差点', danger_type: 'other', danger_level: 1,
        ...(hasOriginal ? { originalImageFile: new File(['original'], 'original.png', { type: 'image/png' }) } : {}),
        processedImageFiles: [new File(['processed'], 'processed.png', { type: 'image/png' })],
      })
      expect(uploads).toEqual(hasOriginal ? ['original', 'processed'] : ['processed'])
      expect(setSubmittedReport).toHaveBeenCalledWith(expect.objectContaining({ originalImage: hasOriginal ? original : null, processedImages: [processed] }))
      expect(response.imageUrl).toBe(hasOriginal ? original : processed)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  describe('写真を保存できなかったとき', () => {
    const broken = () => new Response(JSON.stringify({ message: '壊れた画像です' }), { status: 400 })
    const refused = () => new Response(JSON.stringify({ error: 'きょうの分を使い切りました。' }), { status: 429, headers: { 'Retry-After': '60' } })
    const offline = () => Promise.reject(new TypeError('Failed to fetch'))
    const savedButNoAnswer = (save: () => void) => { save(); return offline() }
    afterEach(() => vi.unstubAllGlobals())

    /** 元の写真 1 枚と加工画像(ふつうは 3 枚)を送る。answers は、何枚目をどう断るか(書かなければ保存できる) */
    const send = async (answers: Record<number, (save: () => void) => Response | Promise<Response>>, processedNames = ['a.png', 'b.png', 'c.png']) => {
      const sent: string[] = []
      const saved: string[] = []
      const toast = vi.fn()
      const setSubmittedReport = vi.fn()
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
        if (url === '/api/reports') return new Response(JSON.stringify({ report: { id: 'report', title: '交差点', image_url: null, processed_image_urls: [] } }))
        if (url !== '/api/image/process') return new Response('{}')
        const name = ((options.body as FormData).get('file') as File).name
        sent.push(name)
        const refuse = answers[sent.length]
        if (refuse) return refuse(() => saved.push(name))
        if (name === 'photo.png') return new Response(JSON.stringify({ imageUrl: original }))
        saved.push(name)
        return new Response(JSON.stringify({ updatedUrls: [...saved] }))
      }))
      const { result } = renderHook(() => useDangerReportSubmit({
        supabase: { auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) } },
        selectedLocation: [139.7, 35.6], selectedUserRoute: null, toast, setSubmittedReport,
      }))
      const file = (name: string) => new File([name], name, { type: 'image/png' })
      const response = await result.current({
        title: '交差点', danger_type: 'other', danger_level: 1,
        originalImageFile: file('photo.png'),
        processedImageFiles: processedNames.map(file),
      })
      const preview = setSubmittedReport.mock.calls[0][0]
      // 知らせは 1 件しか残らないので、最後の 1 件が利用者に見える
      return { sent, response, lastToast: toast.mock.lastCall?.[0], images: [preview.originalImage, ...preview.processedImages] }
    }

    it('全部保存できたら、報告完了を伝える', async () => {
      const { sent, response, lastToast, images } = await send({})
      expect(sent).toEqual(['photo.png', 'a.png', 'b.png', 'c.png'])
      expect(images).toEqual([original, 'a.png', 'b.png', 'c.png'])
      expect(lastToast).toMatchObject({ title: '報告完了' })
      expect(response.unsavedImages).toBeNull()
    })

    it.each([
      ['壊れた画像', broken, '壊れた画像です'],
      ['通信の失敗', offline, 'ネットワークエラー'],
    ])('1 枚だけ保存できなくても(%s)残りを保存し、枚数と理由を伝える', async (_name, refuse, reason) => {
      const { sent, response, lastToast, images } = await send({ 2: refuse })
      expect(sent).toEqual(['photo.png', 'a.png', 'b.png', 'c.png'])
      expect(images).toEqual([original, 'b.png', 'c.png'])
      expect(response.unsavedImages).toEqual({ count: 1, reason: expect.stringContaining(reason) })
      expect(lastToast).toMatchObject({ title: '画像1枚を保存できませんでした', variant: 'destructive' })
      expect(lastToast.description).toContain('報告は送信できました')
      expect(lastToast.description).toContain(reason)
    })

    it('元の写真を保存できなければ、加工画像も送らない(確認する人が、元の様子を見られないため)', async () => {
      const { sent, response, images } = await send({ 1: broken })
      expect(sent).toEqual(['photo.png'])
      expect(images).toEqual([null])
      // 加工画像を、元の写真の代わりに分析へ回さない
      expect(response.imageUrl).toBeNull()
      expect(response.unsavedImages).toEqual({ count: 4, reason: '壊れた画像です' })
    })

    it('回数の上限で断られたら、残りは送らない', async () => {
      const { sent, response, images } = await send({ 2: refused })
      expect(sent).toEqual(['photo.png', 'a.png'])
      expect(images).toEqual([original])
      expect(response.unsavedImages).toEqual({ count: 3, reason: 'きょうの分を使い切りました。' })
    })

    it('続けて 2 回失敗したら、残りは送らない。ちがう理由は、どちらも伝える', async () => {
      const { sent, response } = await send({ 2: broken, 3: offline })
      expect(sent).toEqual(['photo.png', 'a.png', 'b.png'])
      expect(response.unsavedImages).toEqual({ count: 3, reason: expect.stringMatching(/^壊れた画像です ネットワークエラー/) })
    })

    it('あいだに 1 枚保存できていれば、2 回失敗しても続ける', async () => {
      const { sent, response, images } = await send({ 2: broken, 4: broken }, ['a.png', 'b.png', 'c.png', 'd.png'])
      expect(sent).toEqual(['photo.png', 'a.png', 'b.png', 'c.png', 'd.png'])
      expect(images).toEqual([original, 'b.png', 'd.png'])
      expect(response.unsavedImages).toEqual({ count: 2, reason: '壊れた画像です' })
    })

    it('保存はできていて返事だけ届かなかった画像は、保存できなかったと数えない', async () => {
      const { response, lastToast, images } = await send({ 2: savedButNoAnswer })
      expect(images).toEqual([original, 'a.png', 'b.png', 'c.png'])
      expect(response.unsavedImages).toBeNull()
      expect(lastToast).toMatchObject({ title: '報告完了' })
    })
  })
})
