import type { FilterCatalog, FilterDef, FilterMatchMode, TagDef } from './types'

export const EMPTY_CATALOG: FilterCatalog = {
  version: 2,
  filters: [],
  activeTagIds: [],
  matchMode: 'grouped',
  untaggedOnly: false
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

/**
 * 영상의 태그 id가 켜 둔 태그에 맞는지.
 * 켠 태그가 없으면 전부 통과, 태그가 없는 영상은 켠 태그가 있으면 항상 빠진다.
 */
export function matchesFilters(
  videoTagIds: readonly string[],
  filters: readonly FilterDef[],
  activeTagIds: readonly string[],
  mode: FilterMatchMode,
  untaggedOnly = false
): boolean {
  const known = new Set(filters.flatMap((f) => f.tags.map((t) => t.id)))
  if (untaggedOnly) return videoTagIds.every((id) => !known.has(id))
  const active = activeTagIds.filter((id) => known.has(id))
  if (active.length === 0) return true
  const have = new Set(videoTagIds)
  if (mode === 'any') return active.some((id) => have.has(id))
  if (mode === 'all') return active.every((id) => have.has(id))
  return filters.every((f) => {
    const picked = f.tags.filter((t) => active.includes(t.id))
    return picked.length === 0 || picked.some((t) => have.has(t.id))
  })
}

export function findFilterByName(filters: readonly FilterDef[], name: string): FilterDef | undefined {
  const n = name.trim()
  return filters.find((f) => f.name === n)
}

/** 한 필터 안에서 같은 이름(앞뒤 공백 무시, 대소문자 구분)의 태그를 찾는다 */
export function findTagByName(tags: readonly TagDef[], name: string): TagDef | undefined {
  const n = name.trim()
  return tags.find((t) => t.name === n)
}

/** 필터에 태그를 하나 붙인다. 이름이 비었거나 같은 이름이 있으면 null */
export function addTagToFilter(
  catalog: FilterCatalog,
  filterId: string,
  name: string
): { catalog: FilterCatalog; tagId: string } | null {
  const trimmed = name.trim()
  const filter = catalog.filters.find((f) => f.id === filterId)
  if (!filter || !trimmed || findTagByName(filter.tags, trimmed)) return null
  const tagId = newId('tag')
  return {
    tagId,
    catalog: {
      ...catalog,
      filters: catalog.filters.map((f) => (f.id === filterId ? { ...f, tags: [...f.tags, { id: tagId, name: trimmed }] } : f))
    }
  }
}

export function allTagIds(catalog: FilterCatalog): Set<string> {
  return new Set(catalog.filters.flatMap((f) => f.tags.map((t) => t.id)))
}

/** 카탈로그에 없는 id(지운 태그)를 뺀다 */
export function pruneTagIds(catalog: FilterCatalog, ids: readonly string[]): string[] {
  const known = allTagIds(catalog)
  return [...new Set(ids.filter((id) => known.has(id)))]
}

export interface TagGroup {
  filter: FilterDef
  tags: TagDef[]
}

/** 영상에 붙은 태그를 필터별로 묶는다 (필터 순서대로, 태그가 없는 필터는 뺀다) */
export function groupTags(catalog: FilterCatalog, ids: readonly string[]): TagGroup[] {
  const have = new Set(ids)
  return catalog.filters
    .map((filter) => ({ filter, tags: filter.tags.filter((t) => have.has(t.id)) }))
    .filter((g) => g.tags.length > 0)
}

export interface TagRef {
  filter: string
  name: string
}

export function tagRefsFromIds(catalog: FilterCatalog, ids: readonly string[]): TagRef[] {
  return groupTags(catalog, ids).flatMap((g) => g.tags.map((t) => ({ filter: g.filter.name, name: t.name })))
}

/**
 * 필터명+태그명으로 id를 찾고, 없으면 카탈로그에 새로 만든다.
 * 영상 옆 사이드카 파일을 읽어 올 때 쓴다.
 */
export function resolveTagRefs(
  catalog: FilterCatalog,
  refs: readonly TagRef[]
): { catalog: FilterCatalog; tagIds: string[] } {
  let filters = catalog.filters
  const ids: string[] = []
  for (const ref of refs) {
    const filterName = ref.filter.trim()
    const tagName = ref.name.trim()
    if (!filterName || !tagName) continue
    let filter = findFilterByName(filters, filterName)
    if (!filter) {
      filter = { id: newId('flt'), name: filterName, tags: [] }
      filters = [...filters, filter]
    }
    let tag = findTagByName(filter.tags, tagName)
    if (!tag) {
      tag = { id: newId('tag'), name: tagName }
      const target = filter
      const withTag = { ...target, tags: [...target.tags, tag] }
      filters = filters.map((f) => (f.id === target.id ? withTag : f))
    }
    if (!ids.includes(tag.id)) ids.push(tag.id)
  }
  return { catalog: filters === catalog.filters ? catalog : { ...catalog, filters }, tagIds: ids }
}

/**
 * 태그를 다른 자리로 옮긴다. beforeTagId 앞에 끼우고, null이면 그 필터의 맨 끝.
 * 필터 사이로 옮겨도 태그 id가 그대로라서 영상에 붙은 태그는 유지된다.
 * 순서가 달라지지 않으면 같은 배열을 돌려준다.
 */
export function moveTag(
  filters: readonly FilterDef[],
  tagId: string,
  toFilterId: string,
  beforeTagId: string | null
): readonly FilterDef[] {
  const tag = filters.flatMap((f) => f.tags).find((t) => t.id === tagId)
  if (!tag || beforeTagId === tagId || !filters.some((f) => f.id === toFilterId)) return filters
  const next = filters.map((f) => {
    const tags = f.tags.filter((t) => t.id !== tagId)
    if (f.id !== toFilterId) return { ...f, tags }
    const at = beforeTagId ? tags.findIndex((t) => t.id === beforeTagId) : -1
    if (at < 0) tags.push(tag)
    else tags.splice(at, 0, tag)
    return { ...f, tags }
  })
  const key = (fs: readonly FilterDef[]): string => fs.map((f) => `${f.id}:${f.tags.map((t) => t.id).join(',')}`).join('|')
  return key(next) === key(filters) ? filters : next
}
