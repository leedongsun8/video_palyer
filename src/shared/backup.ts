import { allTagIds, catalogHasFilters, normalizeCatalog } from './filters'
import type { FilterCatalog } from './types'

export const BACKUP_KEEP = 7

/** 태그 백업 파일. 필터/태그 목록과 영상별 태그(영상 지문 → 태그 id) */
export interface BackupFile {
  app: 'sage'
  version: 1
  exportedAt: string
  catalog: FilterCatalog
  tags: Record<string, string[]>
}

export function makeBackup(catalog: FilterCatalog, tags: Record<string, string[]>, now = new Date()): BackupFile {
  return { app: 'sage', version: 1, exportedAt: now.toISOString(), catalog, tags }
}

/** 백업 파일 내용을 검사하고 정리한다. 형식이 틀리면 null */
export function parseBackup(text: string): { catalog: FilterCatalog; tags: Record<string, string[]> } | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Partial<BackupFile>
  if (data.app !== 'sage' || !data.catalog || typeof data.catalog !== 'object') return null
  const catalogRaw = data.catalog as FilterCatalog & { filters?: unknown; tabs?: unknown }
  if (!Array.isArray(catalogRaw.filters) && !Array.isArray(catalogRaw.tabs)) return null
  if (!data.tags || typeof data.tags !== 'object' || Array.isArray(data.tags)) return null

  const catalog = normalizeCatalog(data.catalog)
  const known = allTagIds(catalog)
  const tags: Record<string, string[]> = {}
  for (const [fp, ids] of Object.entries(data.tags)) {
    if (!Array.isArray(ids)) continue
    const kept = [...new Set(ids.filter((id): id is string => typeof id === 'string' && known.has(id)))]
    if (kept.length) tags[fp] = kept
  }
  return { catalog, tags }
}

/** 날짜가 들어간 자동 백업 파일 이름. 예: sage-auto-2026-12-13.json */
export function autoBackupName(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `sage-auto-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`
}

/** 오래된 자동 백업 중 지울 것. 이름(날짜)순으로 최근 keep개만 남긴다 */
export function backupsToDelete(names: string[], keep = BACKUP_KEEP): string[] {
  const autos = names.filter((n) => /^sage-auto-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort()
  return autos.slice(0, Math.max(0, autos.length - keep))
}

export function backupHasContent(catalog: FilterCatalog, tags: Record<string, string[]>): boolean {
  return catalogHasFilters(catalog) || Object.keys(tags).length > 0
}
