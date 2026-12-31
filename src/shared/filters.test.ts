import { describe, expect, it } from 'vitest'
import { addTagToFilter, groupTags, matchesCatalog, matchesFilters, moveTag, normalizeCatalog, pruneTagIds, resolveTagRefs, tagRefsFromIds } from './filters'
import type { FilterCatalog, FilterDef } from './types'

const filters: FilterDef[] = [
  {
    id: 'f1',
    name: '국적',
    tags: [
      { id: 'jp', name: '일본' },
      { id: 'kr', name: '한국' }
    ]
  },
  { id: 'f2', name: '나이', tags: [{ id: 'lady', name: '숙녀' }] },
  { id: 'f3', name: '빈 필터', tags: [] }
]
const catalog: FilterCatalog = {
  version: 3,
  activeTabId: 'default',
  tabs: [{ id: 'default', name: '', filters, activeTagIds: [], matchMode: 'grouped', untaggedOnly: false }]
}

describe('matchesFilters', () => {
  it('켠 태그가 없으면 전부 통과', () => {
    expect(matchesFilters([], filters, [], 'grouped')).toBe(true)
  })
  it('지운 태그만 켜져 있으면 전부 통과', () => {
    expect(matchesFilters([], filters, ['gone'], 'all')).toBe(true)
  })
  it('grouped: 같은 필터 안은 OR, 필터끼리는 AND', () => {
    const active = ['jp', 'kr', 'lady']
    expect(matchesFilters(['jp', 'lady'], filters, active, 'grouped')).toBe(true)
    expect(matchesFilters(['kr', 'lady'], filters, active, 'grouped')).toBe(true)
    expect(matchesFilters(['jp'], filters, active, 'grouped')).toBe(false)
    expect(matchesFilters(['lady'], filters, active, 'grouped')).toBe(false)
  })
  it('any: 하나라도', () => {
    expect(matchesFilters(['lady'], filters, ['jp', 'lady'], 'any')).toBe(true)
    expect(matchesFilters(['kr'], filters, ['jp', 'lady'], 'any')).toBe(false)
  })
  it('all: 전부', () => {
    expect(matchesFilters(['jp', 'lady'], filters, ['jp', 'lady'], 'all')).toBe(true)
    expect(matchesFilters(['jp'], filters, ['jp', 'lady'], 'all')).toBe(false)
  })
  it('태그가 없는 영상은 켠 태그가 있으면 빠진다', () => {
    expect(matchesFilters([], filters, ['jp'], 'grouped')).toBe(false)
  })
  it('태그 없음만 보기', () => {
    expect(matchesFilters([], filters, ['jp'], 'grouped', true)).toBe(true)
    expect(matchesFilters(['jp'], filters, [], 'grouped', true)).toBe(false)
    expect(matchesFilters(['gone'], filters, [], 'grouped', true)).toBe(true)
  })
})

describe('태그 묶음', () => {
  it('필터 순서대로 묶고 빈 필터는 뺀다', () => {
    const groups = groupTags(catalog, ['lady', 'kr', 'jp'])
    expect(groups.map((g) => [g.filter.name, g.tags.map((t) => t.name)])).toEqual([
      ['국적', ['일본', '한국']],
      ['나이', ['숙녀']]
    ])
  })
  it('지운 태그 id는 뺀다', () => {
    expect(pruneTagIds(catalog, ['jp', 'gone', 'jp'])).toEqual(['jp'])
  })
})

describe('resolveTagRefs', () => {
  it('이름으로 찾고, 없는 필터·태그는 만든다', () => {
    const refs = tagRefsFromIds(catalog, ['jp', 'lady'])
    expect(refs).toEqual([
      { filter: '국적', name: '일본' },
      { filter: '나이', name: '숙녀' }
    ])
    const r = resolveTagRefs(catalog, [
      { filter: '국적', name: '일본' },
      { filter: '국적', name: '서양' },
      { filter: '모자이크', name: '유' }
    ])
    expect(r.tagIds).toHaveLength(3)
    expect(r.tagIds[0]).toBe('jp')
    expect(r.catalog.tabs[0].filters.map((f) => f.name)).toEqual(['국적', '나이', '빈 필터', '모자이크'])
    expect(r.catalog.tabs[0].filters[0].tags.map((t) => t.name)).toEqual(['일본', '한국', '서양'])
  })
  it('이미 있으면 카탈로그는 그대로', () => {
    const r = resolveTagRefs(catalog, [{ filter: '국적', name: '한국' }])
    expect(r.catalog).toBe(catalog)
    expect(r.tagIds).toEqual(['kr'])
  })
})

describe('moveTag', () => {
  const ids = (fs: readonly FilterDef[], id: string): string[] => fs.find((f) => f.id === id)!.tags.map((t) => t.id)

  it('같은 필터 안에서 앞으로 / 맨 뒤로', () => {
    expect(ids(moveTag(filters, 'kr', 'f1', 'jp'), 'f1')).toEqual(['kr', 'jp'])
    expect(ids(moveTag(filters, 'jp', 'f1', null), 'f1')).toEqual(['kr', 'jp'])
  })

  it('다른 필터로 옮기면 원래 필터에서는 빠진다', () => {
    const moved = moveTag(filters, 'jp', 'f2', null)
    expect(ids(moved, 'f1')).toEqual(['kr'])
    expect(ids(moved, 'f2')).toContain('jp')
  })

  it('자리가 그대로면 같은 배열', () => {
    expect(moveTag(filters, 'jp', 'f1', 'jp')).toBe(filters)
    expect(moveTag(filters, 'jp', 'f1', 'kr')).toBe(filters)
    expect(moveTag(filters, 'nope', 'f1', null)).toBe(filters)
    expect(moveTag(filters, 'jp', 'nope', null)).toBe(filters)
  })
})

describe('addTagToFilter', () => {
  it('빈 필터에도 태그를 붙인다', () => {
    const added = addTagToFilter(catalog, 'f3', '  새태그  ')
    expect(added?.catalog.tabs[0].filters.find((f) => f.id === 'f3')?.tags.map((t) => t.name)).toEqual(['새태그'])
    expect(added?.tagId).toBeTruthy()
  })

  it('같은 이름이나 빈 이름은 거절한다', () => {
    expect(addTagToFilter(catalog, 'f1', '일본')).toBeNull()
    expect(addTagToFilter(catalog, 'f1', '   ')).toBeNull()
    expect(addTagToFilter(catalog, 'missing', '새태그')).toBeNull()
  })
})

describe('태그 탭', () => {
  it('예전 카탈로그는 기본 탭 하나로 옮긴다', () => {
    const next = normalizeCatalog({
      version: 2,
      filters,
      activeTagIds: ['jp', 'gone'],
      matchMode: 'any',
      untaggedOnly: true
    })
    expect(next.version).toBe(3)
    expect(next.tabs).toHaveLength(1)
    expect(next.tabs[0].filters).toHaveLength(3)
    expect(next.tabs[0].activeTagIds).toEqual(['jp'])
    expect(next.tabs[0].matchMode).toBe('any')
    expect(next.tabs[0].untaggedOnly).toBe(true)
  })

  it('거르기는 지금 연 탭만 본다', () => {
    const two: FilterCatalog = {
      version: 3,
      activeTabId: 'b',
      tabs: [
        catalog.tabs[0],
        {
          id: 'b',
          name: '애니',
          filters: [{ id: 'fb', name: '장르', tags: [{ id: 'act', name: '액션' }] }],
          activeTagIds: ['act'],
          matchMode: 'grouped',
          untaggedOnly: false
        }
      ]
    }
    expect(matchesCatalog(['jp'], two)).toBe(false)
    expect(matchesCatalog(['act'], two)).toBe(true)
    expect(groupTags(two, ['jp', 'act']).map((g) => [g.tabName, g.filter.name])).toEqual([
      ['', '국적'],
      ['애니', '장르']
    ])
  })
})
