import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { analyzeWalk, conditionCells, pathFrom, readTrip, sharedView, shareHash, walkPosition, type Coord } from '@/lib/accidents/family'

const area = { latitude: 35.8623, longitude: 139.9715, radius: 1000 as const }
const home: Coord = [139.97012, 35.8653]
const end: Coord = [139.9715, 35.8623]
const point = (id: string, lng: number, lat: number) => ({
  id, longitude: lng, latitude: lat, kind: 'intersection' as const, hours: [1, 2],
})

describe('family map', () => {
  it('counts a stop once on a loop, rejects distant points and orders stops by progress', () => {
    const path = pathFrom([home, home, end, home])
    const walk = analyzeWalk(path, [
      point('last', ...end), point('outside', 139.98, 35.863), point('first', ...home),
    ], area)
    expect(walk.stops.map(s => s.point.id)).toEqual(['first', 'last'])
    expect(walk.count).toBe(6)
    expect(walk.partial).toBe(false)
    expect(walkPosition(walk, 0)).toEqual(home)
    expect(walkPosition(walk, walk.meters / 2)).toEqual(end)
    expect(walkPosition(walk, walk.meters)).toEqual(home)
  })
  it('includes a point next to the middle of a long segment and flags incomplete coverage', () => {
    const walk = analyzeWalk(pathFrom([[139.9715, 35.91], end]), [
      point('near', 139.9719, 35.867), point('far', 139.9722, 35.867),
    ], area)
    expect(walk.partial).toBe(true)
    expect(walk.stops.map(s => s.point.id)).toEqual(['near'])
    expect(() => pathFrom([home, home])).toThrow()
    expect(() => pathFrom([home, [NaN, 33]])).toThrow()
  })
  it('limits shared information to an approximate center, radius and validated filters', () => {
    const hash = shareHash(area, 'morning', 'bicycle')
    expect(hash).not.toContain('35.8623')
    expect(sharedView(hash)).toMatchObject({ area: { latitude: 35.862, radius: 1000 }, period: 'morning', participant: 'bicycle' })
    expect(sharedView('#latitude=1&longitude=1&radius=20')).toBeNull()
    expect(sharedView(hash.replace('morning','unknown'))?.period).toBe('all')
  })
  it('does not accept invalid stored trips', () => {
    const trip = { destination: area, name: '学校', home, via: end }
    expect(readTrip(JSON.stringify(trip))).toEqual(trip)
    expect(readTrip(JSON.stringify({ ...trip, home: [180, 45] }))).toBeNull()
    expect(readTrip('invalid')).toBeNull()
  })
  it('reconciles the reviewed national weather grid and filters by representative center', () => {
    const rows = JSON.parse(readFileSync('public/replay-conditions-2025.json', 'utf8')) as number[][]
    expect(rows.length).toBe(50853)
    expect(new Set(rows.map(r => r[0])).size).toBe(rows.length)
    expect(rows.reduce((n, r) => n + r[1], 0)).toBe(28424)
    expect(rows.reduce((n, r) => n + r[2], 0)).toBe(39593)
    const grid = [[14345 * 100000 + 55988, 1, 2], [123456, 3, 4]]
    expect(conditionCells(grid, area, 'rain').map(c => c.count)).toEqual([1])
    expect(conditionCells(grid, area, 'dusk').map(c => c.count)).toEqual([2])
  })
})
