import { describe, expect, it } from 'vitest'
import { baselineDays, comparePeriod, percent } from '@/supplements/year-end/map/year-end'

describe('year-end personal injury crash map', () => {
  it('covers six full seasons and weights the national mean by counts', () => {
    const { regions, days, national, increasing } = comparePeriod('both')
    expect(days).toBe(84)
    expect(baselineDays).toBe(2100)
    expect(regions).toHaveLength(47)
    expect(new Set(regions.map(r => r.code)).size).toBe(47)
    expect(regions.every(r => r.daily.length === 14 && r.baseline > 0)).toBe(true)
    expect(national.count).toBe(62496)
    expect(national.baseline).toBe(1772530)
    expect(national.dailyMean).toBe(744)
    expect(percent(national.change)).toBe('-11.9%')
    expect(increasing.map(r => r.name)).toEqual(['青森県', '山形県', '秋田県', '北海道', '宮崎県'])
    expect(percent(increasing[4].change)).toBe('+0.04%')
  })

  it('splits the two weeks without changing the comparison period', () => {
    const december = comparePeriod('december')
    const january = comparePeriod('january')
    expect(december.national.count).toBe(36539)
    expect(january.national.count).toBe(25957)
    expect(december.increasing).toHaveLength(33)
    expect(january.increasing.map(r => r.name)).toEqual(['青森県'])
    expect(percent(december.national.change)).toBe('+3.1%')
    expect(percent(january.national.change)).toBe('-26.8%')
    for (const [i, region] of comparePeriod('both').regions.entries()) {
      expect(december.regions[i].usualMean).toBe(region.usualMean)
      expect(january.regions[i].usualMean).toBe(region.usualMean)
      expect(december.regions[i].count + january.regions[i].count).toBe(region.count)
    }
  })
})
