import { describe, expect, it } from 'vitest'
import { numpadSeekPercent } from './numpadSeek'

describe('numpadSeekPercent', () => {
  it('maps numpad digits to tens of percent', () => {
    expect(numpadSeekPercent('Numpad0')).toBe(0)
    expect(numpadSeekPercent('Numpad5')).toBe(50)
    expect(numpadSeekPercent('Numpad9')).toBe(90)
  })

  it('ignores the number row and other keys', () => {
    expect(numpadSeekPercent('Digit5')).toBeNull()
    expect(numpadSeekPercent('ArrowLeft')).toBeNull()
  })
})
