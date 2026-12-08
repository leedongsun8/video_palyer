import { describe, expect, it } from 'vitest'
import { effectiveUpdateChannel } from './types'

describe('effectiveUpdateChannel', () => {
  it('직접 고른 채널을 따른다', () => {
    expect(effectiveUpdateChannel('stable', '0.1.1-beta.3')).toBe('stable')
    expect(effectiveUpdateChannel('beta', '0.1.0')).toBe('beta')
  })

  it('고르지 않았으면 설치된 버전으로 정한다', () => {
    expect(effectiveUpdateChannel(null, '0.1.1-beta.3')).toBe('beta')
    expect(effectiveUpdateChannel(null, '0.1.0')).toBe('stable')
  })
})
