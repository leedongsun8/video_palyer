import type { FilterCatalog, FilterDef, FilterMatchMode, FilterTab, TagDef } from './types'

export const DEFAULT_FILTER_TAB_ID = 'default'

const MODES: FilterMatchMode[] = ['grouped', 'any', 'all']

export function emptyFilterTab(id = DEFAULT_FILTER_TAB_ID, name = ''): FilterTab {
  return { id, name, filters: [], activeTagIds: [], matchMode: 'grouped', untaggedOnly: false }
}

export const EMPTY_CATALOG: FilterCatalog = {
  version: 3,
  tabs: [emptyFilterTab()],
  activeTabId: DEFAULT_FILTER_TAB_ID
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

function cleanFilters(raw: unknown): FilterDef[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((f) => f && isStr(f.id) && isStr(f.name) && Array.isArray(f.tags))
    .map((f) => ({
      id: f.id,
      name: f.name,
      tags: f.tags.filter((t: unknown) => t && isStr((t as TagDef).id) && isStr((t as TagDef).name)).map((t: TagDef) => ({ id: t.id, name: t.name }))
    }))
}

function cleanTab(raw: unknown, used: Set<string>): FilterTab | null {
  if (!raw || typeof raw !== 'object') return null
  const tab = raw as Partial<FilterTab>
  if (typeof tab.id !== 'string' || !tab.id || used.has(tab.id)) return null
  used.add(tab.id)
  const filters = cleanFilters(tab.filters)
  const known = new Set(filters.flatMap((f) => f.tags.map((t) => t.id)))
  const active = Array.isArray(tab.activeTagIds) ? tab.activeTagIds.filter((id) => typeof id === 'string' && known.has(id)) : []
  return {
    id: tab.id,
    name: typeof tab.name === 'string' ? tab.name.trim().slice(0, 40) : '',
    filters,
    activeTagIds: active,
    matchMode: MODES.includes(tab.matchMode as FilterMatchMode) ? (tab.matchMode as FilterMatchMode) : 'grouped',
    untaggedOnly: tab.untaggedOnly === true
  }
}

/**
 * 저장된 카탈로그를 읽는다. 예전 파일은 필터가 한곳이라 기본 탭 하나로 옮긴다.
 * JsonFile이 예전 파일에 빈 기본 탭을 붙일 수 있어, version 3이 아니면 예전 필터를 우선한다.
 */
export function normalizeCatalog(raw: unknown): FilterCatalog {
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
  if (!data) return EMPTY_CATALOG

  const legacy = Array.isArray(data.filters) && data.version !== 3
  if (legacy) {
    const filters = cleanFilters(data.filters)
    const known = new Set(filters.flatMap((f) => f.tags.map((t) => t.id)))
    const active = Array.isArray(data.activeTagIds) ? data.activeTagIds.filter((id) => typeof id === 'string' && known.has(id)) : []
    return {
      version: 3,
      activeTabId: DEFAULT_FILTER_TAB_ID,
      tabs: [
        {
          id: DEFAULT_FILTER_TAB_ID,
          name: '',
          filters,
          activeTagIds: active,
          matchMode: MODES.includes(data.matchMode as FilterMatchMode) ? (data.matchMode as FilterMatchMode) : 'grouped',
          untaggedOnly: data.untaggedOnly === true
        }
      ]
    }
  }

  const used = new Set<string>()
  const tabs = (Array.isArray(data.tabs) ? data.tabs : []).map((tab) => cleanTab(tab, used)).filter((tab): tab is FilterTab => !!tab)
  if (!tabs.length) return EMPTY_CATALOG
  const activeTabId = typeof data.activeTabId === 'string' && tabs.some((t) => t.id === data.activeTabId) ? data.activeTabId : tabs[0].id
  return { version: 3, tabs, activeTabId }
}

export function activeFilterTab(catalog: FilterCatalog): FilterTab {
  return catalog.tabs.find((tab) => tab.id === catalog.activeTabId) ?? catalog.tabs[0] ?? emptyFilterTab()
}

export function updateActiveTab(catalog: FilterCatalog, patch: (tab: FilterTab) => FilterTab): FilterCatalog {
  const id = activeFilterTab(catalog).id
  return { ...catalog, tabs: catalog.tabs.map((tab) => (tab.id === id ? patch(tab) : tab)) }
}

export function catalogFilters(catalog: FilterCatalog): FilterDef[] {
  return catalog.tabs.flatMap((tab) => tab.filters)
}

export function catalogHasFilters(catalog: FilterCatalog): boolean {
  return catalog.tabs.some((tab) => tab.filters.length > 0)
}

export function catalogFilterCount(catalog: FilterCatalog): number {
  return catalog.tabs.reduce((n, tab) => n + tab.filters.length, 0)
}

export function matchesCatalog(videoTagIds: readonly string[], catalog: FilterCatalog): boolean {
  const tab = activeFilterTab(catalog)
  return matchesFilters(videoTagIds, tab.filters, tab.activeTagIds, tab.matchMode, tab.untaggedOnly)
}

export function catalogIsFiltering(catalog: FilterCatalog): boolean {
  const tab = activeFilterTab(catalog)
  return tab.untaggedOnly || tab.activeTagIds.length > 0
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
  const tab = catalog.tabs.find((item) => item.filters.some((f) => f.id === filterId))
  const filter = tab?.filters.find((f) => f.id === filterId)
  if (!tab || !filter || !trimmed || findTagByName(filter.tags, trimmed)) return null
  const tagId = newId('tag')
  return {
    tagId,
    catalog: {
      ...catalog,
      tabs: catalog.tabs.map((item) =>
        item.id === tab.id
          ? { ...item, filters: item.filters.map((f) => (f.id === filterId ? { ...f, tags: [...f.tags, { id: tagId, name: trimmed }] } : f)) }
          : item
      )
    }
  }
}

export function allTagIds(catalog: FilterCatalog): Set<string> {
  return new Set(catalogFilters(catalog).flatMap((f) => f.tags.map((t) => t.id)))
}

/** 카탈로그에 없는 id(지운 태그)를 뺀다 */
export function pruneTagIds(catalog: FilterCatalog, ids: readonly string[]): string[] {
  if (!Array.isArray(ids)) return []
  const known = allTagIds(catalog)
  return [...new Set(ids.filter((id) => known.has(id)))]
}

export interface TagGroup {
  filter: FilterDef
  tags: TagDef[]
  /** 탭이 둘 이상일 때 어느 탭의 필터인지 */
  tabName?: string
}

/** 영상에 붙은 태그를 탭·필터별로 묶는다. 태그가 없는 필터는 뺀다 */
export function groupTags(catalog: FilterCatalog, ids: readonly string[]): TagGroup[] {
  const have = new Set(ids)
  const many = catalog.tabs.length > 1
  return catalog.tabs.flatMap((tab) =>
    tab.filters
      .map((filter) => ({ filter, tags: filter.tags.filter((t) => have.has(t.id)), tabName: many ? tab.name : undefined }))
      .filter((g) => g.tags.length > 0)
  )
}

export interface TagRef {
  filter: string
  name: string
}

export function tagRefsFromIds(catalog: FilterCatalog, ids: readonly string[]): TagRef[] {
  return groupTags(catalog, ids).flatMap((g) => g.tags.map((t) => ({ filter: g.filter.name, name: t.name })))
}

/**
 * 필터명+태그명으로 id를 찾고, 없으면 지금 연 탭에 새로 만든다.
 * 영상 옆 사이드카 파일을 읽어 올 때 쓴다.
 */
export function resolveTagRefs(
  catalog: FilterCatalog,
  refs: readonly TagRef[]
): { catalog: FilterCatalog; tagIds: string[] } {
  const tab = activeFilterTab(catalog)
  let filters = tab.filters
  const ids: string[] = []
  const findExisting = (filterName: string, tagName: string): TagDef | undefined => {
    for (const item of catalog.tabs) {
      const list = item.id === tab.id ? filters : item.filters
      const filter = findFilterByName(list, filterName)
      const tag = filter && findTagByName(filter.tags, tagName)
      if (tag) return tag
    }
    return undefined
  }
  for (const ref of refs) {
    const filterName = ref.filter.trim()
    const tagName = ref.name.trim()
    if (!filterName || !tagName) continue
    const existing = findExisting(filterName, tagName)
    if (existing) {
      if (!ids.includes(existing.id)) ids.push(existing.id)
      continue
    }
    let filter = findFilterByName(filters, filterName)
    if (!filter) {
      filter = { id: newId('flt'), name: filterName, tags: [] }
      filters = [...filters, filter]
    }
    const tag = { id: newId('tag'), name: tagName }
    const target = filter
    filters = filters.map((f) => (f.id === target.id ? { ...f, tags: [...f.tags, tag] } : f))
    if (!ids.includes(tag.id)) ids.push(tag.id)
  }
  if (filters === tab.filters) return { catalog, tagIds: ids }
  return {
    catalog: { ...catalog, tabs: catalog.tabs.map((item) => (item.id === tab.id ? { ...item, filters } : item)) },
    tagIds: ids
  }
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

export function filterTabName(tab: FilterTab, fallback: string): string {
  return tab.name || fallback
}
