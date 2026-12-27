import { describe, expect, it } from 'vitest'
import { playlistCenterScrollTop } from './playlistScroll'

describe('playlistCenterScrollTop', () => {
  it('puts the row in the middle of the list', () => {
    expect(playlistCenterScrollTop(200, 400, 40, 1000)).toBe(320)
  })

  it('stops at the start of the list', () => {
    expect(playlistCenterScrollTop(200, 10, 40, 1000)).toBe(0)
  })

  it('stops at the end of the list', () => {
    expect(playlistCenterScrollTop(200, 960, 40, 1000)).toBe(800)
  })
})
