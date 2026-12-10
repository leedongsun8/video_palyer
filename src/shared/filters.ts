import type { FilterDef, FilterMatchMode, TagDef } from './types'

/** 영상 태그 id 목록이 한 필터(필터 안 태그는 OR)에 맞는지 */
export function matchesOneFilter(videoTagIds: readonly string[], filter: FilterDef): boolean {
  if (filter.tagIds.length === 0) return false
  const set = new Set(videoTagIds)
  return filter.tagIds.some((id) => set.has(id))
}

/**
 * 고른 필터들에 영상이 맞는지.
 * - active가 비면 전체 통과
 * - any: 필터 중 하나라도 맞으면
 * - all: 고른 필터를 전부 맞아야
 */
export function matchesFilters(
  videoTagIds: readonly string[],
  filters: readonly FilterDef[],
  activeFilterIds: readonly string[],
  mode: FilterMatchMode
): boolean {
  if (activeFilterIds.length === 0) return true
  const active = filters.filter((f) => activeFilterIds.includes(f.id))
  if (active.length === 0) return true
  if (mode === 'all') return active.every((f) => matchesOneFilter(videoTagIds, f))
  return active.some((f) => matchesOneFilter(videoTagIds, f))
}

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

/** 같은 이름(앞뒤 공백 무시, 대소문자 구분)의 태그를 찾는다 */
export function findTagByName(tags: readonly TagDef[], name: string): TagDef | undefined {
  const n = name.trim()
  return tags.find((t) => t.name === n)
}
