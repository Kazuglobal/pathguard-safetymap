import { parseReplayArea } from '@/lib/accidents/replay'
import { replay } from '@/lib/accidents/replay-server'
import { rankingDatabase } from '@/lib/accidents/server'

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' }
  const area = parseReplayArea(new URL(request.url).searchParams)
  if (!area) return Response.json({ error: '検索範囲を確認してください' }, { status: 400, headers })
  try {
    return Response.json(await replay(rankingDatabase(), area), { headers })
  } catch {
    return Response.json({ error: '集計を読み込めませんでした' }, { status: 503, headers })
  }
}
