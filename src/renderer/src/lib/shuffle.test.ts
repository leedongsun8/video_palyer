import { describe, expect, it } from 'vitest'
import { drawBag, pickShuffle, shuffled } from './shuffle'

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


describe('drawBag', () => {
  it('한 바퀴 동안 같은 영상이 다시 나오지 않는다', () => {
    const pool = [0, 1, 2, 3]
    let current = 0
    let bag: number[] = []
    const seen = [current]
    for (let n = 0; n < 3; n++) {
      const drawn = drawBag(bag, pool, current, () => 0.3)!
      expect(seen).not.toContain(drawn.next)
      seen.push(drawn.next)
      bag = drawn.bag
      current = drawn.next
    }
    expect([...seen].sort()).toEqual(pool)
    const again = drawBag(bag, pool, current, () => 0.7)!
    expect(again.next).not.toBe(current)
  })
})

describe('shuffled', () => {
  it('같은 항목을 모두 한 번씩 담는다', () => {
    const src = [1, 2, 3, 4, 5, 6, 7, 8]
    const out = shuffled(src, () => 0.42)
    expect([...out].sort((a, b) => a - b)).toEqual(src)
    expect(src).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })
})
