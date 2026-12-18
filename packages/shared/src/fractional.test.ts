import { describe, expect, it } from 'vitest'
import {
  MIN_POSITION_GAP,
  POSITION_GAP,
  byPosition,
  insertPosition,
  needsRebalance,
  positionBetween,
  rebalancedPositions,
} from './index.js'

describe('positionBetween', () => {
  it('returns the default gap for an empty list', () => {
    expect(positionBetween(null, null)).toBe(POSITION_GAP)
  })

  it('halves when inserting at the start', () => {
    expect(positionBetween(null, 1024)).toBe(512)
  })

  it('appends with a full gap at the end', () => {
    expect(positionBetween(1024, null)).toBe(2048)
  })

  it('takes the midpoint between neighbours', () => {
    expect(positionBetween(100, 200)).toBe(150)
  })

  it('rejects inverted neighbours', () => {
    expect(() => positionBetween(200, 100)).toThrow(RangeError)
    expect(() => positionBetween(100, 100)).toThrow(RangeError)
  })

  it('rejects a non-positive next position at the start', () => {
    expect(() => positionBetween(null, 0)).toThrow(RangeError)
  })
})

describe('insertPosition', () => {
  const items = [{ position: 100 }, { position: 200 }, { position: 400 }]

  it('inserts before the first item', () => {
    expect(insertPosition(items, 0)).toBe(50)
  })

  it('inserts between items', () => {
    expect(insertPosition(items, 1)).toBe(150)
    expect(insertPosition(items, 2)).toBe(300)
  })

  it('appends after the last item', () => {
    expect(insertPosition(items, 3)).toBe(1424)
  })

  it('rejects out-of-bounds indexes', () => {
    expect(() => insertPosition(items, -1)).toThrow(RangeError)
    expect(() => insertPosition(items, 4)).toThrow(RangeError)
  })
})

describe('rebalancing', () => {
  it('detects a collapsed gap', () => {
    expect(needsRebalance(1, 1 + MIN_POSITION_GAP / 2)).toBe(true)
    expect(needsRebalance(1, 2)).toBe(false)
    expect(needsRebalance(null, 1)).toBe(false)
    expect(needsRebalance(1, null)).toBe(false)
  })

  it('eventually needs a rebalance after repeated midpoint inserts', () => {
    let prev = 0
    let next = POSITION_GAP
    let inserts = 0
    while (!needsRebalance(prev, next) && inserts < 100) {
      const mid = positionBetween(prev, next)
      next = mid
      inserts += 1
    }
    expect(inserts).toBeLessThan(100)
    expect(needsRebalance(prev, next)).toBe(true)
  })

  it('produces strictly increasing, evenly spaced positions', () => {
    const positions = rebalancedPositions(5)
    expect(positions).toEqual([1024, 2048, 3072, 4096, 5120])
    for (let i = 1; i < positions.length; i += 1) {
      expect(positions[i]!).toBeGreaterThan(positions[i - 1]!)
    }
  })
})

describe('byPosition', () => {
  it('sorts by position and breaks ties by id', () => {
    const items = [
      { id: 'b', position: 2 },
      { id: 'a', position: 2 },
      { id: 'c', position: 1 },
    ]
    expect([...items].sort(byPosition).map((i) => i.id)).toEqual(['c', 'a', 'b'])
  })
})
