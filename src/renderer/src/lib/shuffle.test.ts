import { describe, expect, it } from 'vitest'
import { pickShuffle } from './shuffle'

const all = [0, 1, 2, 3, 4]

describe('pickShuffle', () => {
  it('only picks unseen items in unseen mode', () => {
    const seen = new Set([0, 1, 3])
    for (let r = 0; r < 1; r += 0.05) {
      const p = pickShuffle(all, (i) => seen.has(i), 0, 'unseen', () => r)
      expect(p?.restarted).toBe(false)
      expect([2, 4]).toContain(p?.index)
    }
  })

  it('watches every item once before restarting', () => {
    const seen = new Set<number>()
    let current = -1
    const order: number[] = []
    for (let n = 0; n < all.length; n++) {
      const p = pickShuffle(all, (i) => seen.has(i), current, 'unseen')!
      expect(p.restarted).toBe(false)
      seen.add(p.index)
      order.push(p.index)
      current = p.index
    }
    expect([...order].sort()).toEqual(all)
    const again = pickShuffle(all, (i) => seen.has(i), current, 'unseen')!
    expect(again.restarted).toBe(true)
    expect(again.index).not.toBe(current)
  })

  it('ignores seen state in random mode but avoids repeating the current item', () => {
    for (let r = 0; r < 1; r += 0.05) {
      const p = pickShuffle(all, () => true, 2, 'random', () => r)!
      expect(p.restarted).toBe(false)
      expect(p.index).not.toBe(2)
    }
  })

  it('handles a single item and an empty list', () => {
    expect(pickShuffle([0], () => true, 0, 'random')).toEqual({ index: 0, restarted: false })
    expect(pickShuffle([0], () => true, 0, 'unseen')).toEqual({ index: 0, restarted: true })
    expect(pickShuffle([], () => false, -1, 'unseen')).toBeNull()
  })

  it('can be limited to newly added items', () => {
    const p = pickShuffle([3, 4], () => false, -1, 'unseen', () => 0.99)!
    expect(p.index).toBe(4)
  })
})
