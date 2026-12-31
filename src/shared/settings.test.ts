import { describe, expect, it } from 'vitest'
import { DEFAULT_SEEK_ALT, DEFAULT_SEEK_ARROW, DEFAULT_SEEK_CTRL, DEFAULT_SEEK_SHIFT } from './seekSteps'
import { normalizeSettings } from './settings'
import type { Settings } from './types'

const defaults: Settings = {
  volume: 1,
  muted: false,
  language: null,
  playlistOpen: true,
  filterOpen: true,
  bookmarksOpen: true,
  filterWidth: 240,
  playlistWidth: 280,
  bookmarksHeight: 120,
  repeat: 'none',
  shuffle: 'off',
  resumePlayback: true,
  gpuTranscode: true,
  subtitleFontSize: 32,
  updateChannel: null,
  bookmarkScope: 'current',
  bookmarkSort: 'time',
  bookmarkRandomIds: [],
  bookmarkCardWidth: 112,
  deckVideo: null,
  deckKey: null,
  seekArrow: DEFAULT_SEEK_ARROW,
  seekShift: DEFAULT_SEEK_SHIFT,
  seekCtrl: DEFAULT_SEEK_CTRL,
  seekAlt: DEFAULT_SEEK_ALT
}

describe('normalizeSettings', () => {
  it('깨진 언어와 책갈피 순서는 화면을 그릴 수 있는 값으로 바꾼다', () => {
    const next = normalizeSettings(
      { language: 'ko-KR', bookmarkSort: 'random', bookmarkRandomIds: null, filterWidth: null },
      defaults
    )
    expect(next.language).toBe('ko')
    expect(next.bookmarkRandomIds).toEqual([])
    expect(next.filterWidth).toBe(240)
    expect(next.bookmarkSort).toBe('random')
    expect(next.seekArrow).toEqual(DEFAULT_SEEK_ARROW)
  })

  it('건너뛰기 설정은 초와 프레임으로 저장한다', () => {
    const next = normalizeSettings({ seekArrow: { amount: 8, unit: 'frames' }, seekAlt: { amount: 0, unit: 'seconds' } }, defaults)
    expect(next.seekArrow).toEqual({ amount: 8, unit: 'frames' })
    expect(next.seekAlt).toEqual({ amount: 1, unit: 'seconds' })
  })

  it('멀쩡한 설정은 그대로 둔다', () => {
    const saved: Settings = { ...defaults, language: 'en', volume: 0.4, bookmarkRandomIds: ['a'] }
    expect(normalizeSettings(saved, defaults)).toEqual(saved)
  })
})
