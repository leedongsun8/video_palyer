import { describe, expect, it } from 'vitest'
import { productCodeFromName } from './productCode'

describe('productCodeFromName', () => {
  it('파일명 앞의 품번을 읽는다', () => {
    expect(productCodeFromName('MIFD-627 대박 이쁘다.mp4')).toBe('MIFD-627')
    expect(productCodeFromName('mifd_627.mp4')).toBe('MIFD-627')
    expect(productCodeFromName('FC2-PPV-1234567.mp4')).toBe('FC2-PPV-1234567')
  })

  it('품번이 없으면 비운다', () => {
    expect(productCodeFromName('책갈피.mp4')).toBeNull()
    expect(productCodeFromName('01 기본 H264.mp4')).toBeNull()
  })
})
