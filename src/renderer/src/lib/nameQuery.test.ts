import { describe, expect, it } from 'vitest'
import { nameMatchesQuery } from './nameQuery'

describe('nameMatchesQuery', () => {
  it('matches a partial file name', () => {
    expect(nameMatchesQuery('여름휴가.mp4', '휴가')).toBe(true)
  })

  it('ignores case and surrounding spaces', () => {
    expect(nameMatchesQuery('Clip.MP4', '  clip ')).toBe(true)
  })

  it('rejects a name that does not contain the query', () => {
    expect(nameMatchesQuery('가.mp4', '나')).toBe(false)
  })

  it('shows every name when the query is empty', () => {
    expect(nameMatchesQuery('가.mp4', '   ')).toBe(true)
  })
})
