// scripts/accidents/school_route_inspections.py で文部科学省の都道府県別表から生成。
import inspection from '@/lib/data/school-route-inspections.json'

export const INSPECTION_CSV = '/data/lp/school-route-inspections-2026-03.csv'
export const INSPECTION_REPORTS = [inspection.previous, inspection.current] as const
const byRegion: Readonly<Record<string, typeof inspection.counts.jp>> = inspection.counts

export function inspectionCounts(code = 'jp') {
  if (!Object.hasOwn(byRegion, code)) throw new Error('通学路合同点検の対象外の地域です')
  const { required, completed2025, completed2026 } = byRegion[code]
  // 2026年3月末の別表では、全県で「暫定的な安全対策を含む対策済」の数が対象総数と一致する。
  return { required, completed2025, completed2026, temporary: required - completed2026 }
}
