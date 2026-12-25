import { redirect } from 'next/navigation'

import { explorerPath, readExplorerState } from '@/lib/accidents/explorer-url'

type Search = Record<string, string | string[] | undefined>

/**
 * 前の版の、地点ごとのページ。前の番号の場所はもうないので、同じ町・同じ条件の一覧へ送る。
 */
export default async function Page({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams
  const get = (key: string) => { const value = search[key]; return typeof value === 'string' ? value : null }
  redirect(explorerPath({ ...readExplorerState({ get }), placeId: '' }))
}
