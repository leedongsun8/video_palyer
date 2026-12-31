import { describe, expect, it } from 'vitest'
import { nameMatchesQuery } from './nameQuery'

describe('nameMatchesQuery', () => {
  it('matches part of the file name regardless of case', () => {
    expect(nameMatchesQuery('02 MKV AC3.mkv', 'mkv')).toBe(true)
    expect(nameMatchesQuery('03 옛날 AVI.avi', 'avi')).toBe(true)
  })

  it('rejects a name that does not contain the query', () => {
    expect(nameMatchesQuery('01 기본 H264.mp4', 'avi')).toBe(false)
  })

  it('treats a blank query as no search', () => {
    expect(nameMatchesQuery('01 기본 H264.mp4', '   ')).toBe(true)
  })
})
