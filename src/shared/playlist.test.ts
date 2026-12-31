import { describe, expect, it } from 'vitest'
import { emptyPlaylist, normalizePlaylist } from './playlist'

describe('normalizePlaylist', () => {
  it('moves an older single playlist into the default tab', () => {
    const saved = normalizePlaylist({ paths: ['a.mp4', 'b.mp4'], current: 1 })
    expect(saved.tabs).toHaveLength(1)
    expect(saved.tabs[0].paths).toEqual(['a.mp4', 'b.mp4'])
    expect(saved.tabs[0].current).toBe(1)
    expect(saved.activeId).toBe(saved.tabs[0].id)
    expect(saved.playingId).toBe(saved.tabs[0].id)
  })

  it('keeps separate tab lists and drops missing files', () => {
    const saved = normalizePlaylist(
      {
        tabs: [
          { id: 'drama', name: '드라마', paths: ['a.mp4', 'gone.mp4'], current: 0 },
          { id: 'show', name: '예능', paths: ['b.mp4'], current: 0 }
        ],
        activeId: 'show',
        playingId: 'drama'
      },
      (path) => path !== 'gone.mp4'
    )
    expect(saved.tabs.map((t) => t.paths)).toEqual([['a.mp4'], ['b.mp4']])
    expect(saved.activeId).toBe('show')
    expect(saved.playingId).toBe('drama')
  })

  it('falls back to an empty default tab', () => {
    expect(normalizePlaylist(null)).toEqual(emptyPlaylist())
    expect(normalizePlaylist({ tabs: [] }).tabs).toHaveLength(1)
  })
})
