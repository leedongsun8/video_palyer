import { describe, expect, it } from 'vitest'
import { matchesFilters, matchesOneFilter } from './filters'
import type { FilterDef } from './types'

const filters: FilterDef[] = [
  { id: 'f1', name: 'A', tagIds: ['t1', 't2'] },
  { id: 'f2', name: 'B', tagIds: ['t3'] },
  { id: 'f3', name: 'empty', tagIds: [] }
]

describe('matchesOneFilter', () => {
  it('필터 안 태그는 OR', () => {
    expect(matchesOneFilter(['t1'], filters[0])).toBe(true)
    expect(matchesOneFilter(['t2'], filters[0])).toBe(true)
    expect(matchesOneFilter(['t3'], filters[0])).toBe(false)
  })
  it('태그가 없는 필터는 맞지 않음', () => {
    expect(matchesOneFilter(['t1'], filters[2])).toBe(false)
  })
})

describe('matchesFilters', () => {
  it('고른 필터가 없으면 전부', () => {
    expect(matchesFilters(['t9'], filters, [], 'any')).toBe(true)
  })
  it('any: 필터 중 하나라도', () => {
    expect(matchesFilters(['t1'], filters, ['f1', 'f2'], 'any')).toBe(true)
    expect(matchesFilters(['t3'], filters, ['f1', 'f2'], 'any')).toBe(true)
    expect(matchesFilters(['t9'], filters, ['f1', 'f2'], 'any')).toBe(false)
  })
  it('all: 고른 필터를 전부', () => {
    expect(matchesFilters(['t1', 't3'], filters, ['f1', 'f2'], 'all')).toBe(true)
    expect(matchesFilters(['t1'], filters, ['f1', 'f2'], 'all')).toBe(false)
  })
})
