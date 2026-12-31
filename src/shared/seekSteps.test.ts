import { describe, expect, it } from 'vitest'
import { DEFAULT_SEEK_ALT, DEFAULT_SEEK_ARROW, normalizeSeekStep } from './seekSteps'

describe('normalizeSeekStep', () => {
  it('초와 프레임 범위를 벗어난 값은 맞춘다', () => {
    expect(normalizeSeekStep({ amount: 0, unit: 'seconds' }, DEFAULT_SEEK_ARROW)).toEqual({ amount: 1, unit: 'seconds' })
    expect(normalizeSeekStep({ amount: 12.6, unit: 'frames' }, DEFAULT_SEEK_ALT)).toEqual({ amount: 13, unit: 'frames' })
    expect(normalizeSeekStep({ amount: 5000, unit: 'seconds' }, DEFAULT_SEEK_ARROW)).toEqual({ amount: 3600, unit: 'seconds' })
  })

  it('깨진 값은 기본 건너뛰기로 둔다', () => {
    expect(normalizeSeekStep(null, DEFAULT_SEEK_ARROW)).toEqual(DEFAULT_SEEK_ARROW)
    expect(normalizeSeekStep({ amount: '5', unit: 'minutes' }, DEFAULT_SEEK_ALT)).toEqual(DEFAULT_SEEK_ALT)
  })
})
