import { describe, expect, it } from 'vitest'
import { findNearbyBookmark, sanitizeBookmarks, sortBookmarks } from './bookmarks'

describe('bookmarks', () => {
  it('시간순으로 정렬', () => {
    expect(sortBookmarks([{ id: 'b', time: 30 }, { id: 'a', time: 5 }]).map((b) => b.id)).toEqual(['a', 'b'])
  })

  it('0.5초 안에 있는 책갈피를 찾음', () => {
    const list = [{ id: 'a', time: 10 }]
    expect(findNearbyBookmark(list, 10.4)?.id).toBe('a')
    expect(findNearbyBookmark(list, 10.6)).toBeUndefined()
  })

  it('깨진 값은 버리고 정렬', () => {
    const out = sanitizeBookmarks([
      { id: 'b', time: 20 },
      { id: 'a', time: 3.33333 },
      { id: 'a', time: 4 },
      { id: 'c', time: -1 },
      { id: '', time: 1 },
      null,
      'x'
    ])
    expect(out).toEqual([{ id: 'a', time: 3.333 }, { id: 'b', time: 20 }])
    expect(sanitizeBookmarks(undefined)).toEqual([])
  })
})
