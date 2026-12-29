import { describe, expect, it } from 'vitest'
import { parseFrameRate } from './formats'

describe('parseFrameRate', () => {
  it('parses ffprobe fractions', () => {
    expect(parseFrameRate('30000/1001')).toBeCloseTo(29.97, 2)
    expect(parseFrameRate('25/1')).toBe(25)
    expect(parseFrameRate('60')).toBe(60)
  })

  it('falls back to the next rate when one is unknown', () => {
    expect(parseFrameRate('0/0', '24/1')).toBe(24)
    expect(parseFrameRate(undefined, '90000/1')).toBeUndefined()
    expect(parseFrameRate()).toBeUndefined()
  })
})
