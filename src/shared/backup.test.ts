import { describe, expect, it } from 'vitest'
import { autoBackupName, backupsToDelete, makeBackup, parseBackup } from './backup'
import type { FilterCatalog } from './types'

const catalog: FilterCatalog = {
  version: 3,
  activeTabId: 'default',
  tabs: [
    {
      id: 'default',
      name: '',
      filters: [{ id: 'f1', name: '국적', tags: [{ id: 't1', name: '일본' }, { id: 't2', name: '한국' }] }],
      activeTagIds: ['t1', 'gone'],
      matchMode: 'any',
      untaggedOnly: false
    }
  ]
}

describe('backup', () => {
  it('만든 백업을 그대로 읽는다', () => {
    const text = JSON.stringify(makeBackup(catalog, { 'fp-a': ['t1', 't2'] }))
    const parsed = parseBackup(text)
    expect(parsed?.catalog.tabs[0].filters[0].tags).toHaveLength(2)
    expect(parsed?.catalog.tabs[0].activeTagIds).toEqual(['t1'])
    expect(parsed?.catalog.tabs[0].matchMode).toBe('any')
    expect(parsed?.tags).toEqual({ 'fp-a': ['t1', 't2'] })
  })

  it('예전 백업의 필터는 기본 탭으로 옮긴다', () => {
    const text = JSON.stringify({
      app: 'sage',
      version: 1,
      exportedAt: '2026-12-01T00:00:00.000Z',
      catalog: {
        version: 2,
        filters: [{ id: 'f1', name: '국적', tags: [{ id: 't1', name: '일본' }] }],
        activeTagIds: ['t1'],
        matchMode: 'grouped',
        untaggedOnly: false
      },
      tags: { 'fp-a': ['t1'] }
    })
    const parsed = parseBackup(text)
    expect(parsed?.catalog.version).toBe(3)
    expect(parsed?.catalog.tabs[0].filters[0].tags[0].name).toBe('일본')
    expect(parsed?.tags).toEqual({ 'fp-a': ['t1'] })
  })

  it('없는 태그 id와 빈 항목은 버린다', () => {
    const text = JSON.stringify(makeBackup(catalog, { a: ['nope'], b: ['t2', 't2', 7 as never] }))
    expect(parseBackup(text)?.tags).toEqual({ b: ['t2'] })
  })

  it('형식이 틀리면 null', () => {
    expect(parseBackup('not json')).toBeNull()
    expect(parseBackup('{}')).toBeNull()
    expect(parseBackup(JSON.stringify({ app: 'other', catalog, tags: {} }))).toBeNull()
  })

  it('자동 백업은 최근 7개만 남긴다', () => {
    const names = Array.from({ length: 10 }, (_, i) => `sage-auto-2026-12-${String(i + 1).padStart(2, '0')}.json`)
    names.push('mine.json')
    expect(backupsToDelete(names)).toEqual(names.slice(0, 3))
  })

  it('자동 백업 파일 이름', () => {
    expect(autoBackupName(new Date(2026, 11, 3))).toBe('sage-auto-2026-12-03.json')
  })
})
