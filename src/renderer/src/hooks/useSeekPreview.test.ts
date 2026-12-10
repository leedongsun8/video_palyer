import { describe, expect, it } from 'vitest'
import { previewBucket } from './useSeekPreview'

describe('previewBucket', () => {
  it('짧은 영상은 1초 단위로 묶는다', () => {
    expect(previewBucket(12.4, 60)).toBe(12)
    expect(previewBucket(12.6, 60)).toBe(13)
  })

  it('긴 영상도 최대 10초 단위', () => {
    expect(previewBucket(3604, 7200)).toBe(3600)
    expect(previewBucket(3606, 7200)).toBe(3610)
  })

  it('끝을 넘지 않는다', () => {
    expect(previewBucket(60, 60)).toBe(59.5)
    expect(previewBucket(-3, 60)).toBe(0)
  })
})
