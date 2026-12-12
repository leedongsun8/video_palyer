import { existsSync, promises as fs } from 'node:fs'
import type { FilterCatalog } from '@shared/types'
import { pruneTagIds, resolveTagRefs, tagRefsFromIds, type TagRef } from '@shared/filters'
import { getFilterCatalog, getVideoTags, hasVideoTags, setFilterCatalog, setVideoTags } from './store'

/** 영상 옆 태그 파일. 예: movie.mp4 → movie.mp4.sage-tags.json */
export function sidecarPath(videoPath: string): string {
  return `${videoPath}.sage-tags.json`
}

interface SidecarFile {
  version: 2
  tags: TagRef[]
}

export async function readSidecarTags(videoPath: string): Promise<TagRef[]> {
  const file = sidecarPath(videoPath)
  if (!existsSync(file)) return []
  try {
    const data = JSON.parse(await fs.readFile(file, 'utf8')) as Partial<SidecarFile>
    if (!Array.isArray(data.tags)) return []
    return data.tags.filter(
      (t): t is TagRef =>
        !!t && typeof t.filter === 'string' && typeof t.name === 'string' && !!t.filter.trim() && !!t.name.trim()
    )
  } catch {
    return []
  }
}

export async function writeSidecarTags(videoPath: string, refs: TagRef[]): Promise<void> {
  const file = sidecarPath(videoPath)
  if (refs.length === 0) {
    if (existsSync(file)) await fs.unlink(file)
    return
  }
  const body: SidecarFile = { version: 2, tags: refs }
  const tmp = file + '.tmp'
  await fs.writeFile(tmp, JSON.stringify(body, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

/** 휴지통으로 보낼 때 사이드카도 같이 지울 경로 */
export function sidecarIfExists(videoPath: string): string | null {
  const p = sidecarPath(videoPath)
  return existsSync(p) ? p : null
}

/** 앱 저장 + 영상 옆 사이드카에 같이 기록 */
export async function assignVideoTags(path: string, tagIds: string[]): Promise<string[]> {
  const catalog = getFilterCatalog()
  const ids = pruneTagIds(catalog, tagIds)
  setVideoTags(path, ids)
  await writeSidecarTags(path, tagRefsFromIds(catalog, ids))
  return ids
}

/**
 * 목록에 있는 영상들의 태그를 읽는다.
 * 앱에 기록이 있으면 그것을(지운 태그는 뺀다), 없으면 영상 옆 사이드카를 읽어 오고
 * 카탈로그에 없는 필터/태그는 새로 만든다.
 */
export async function syncTagsForPaths(paths: string[]): Promise<{
  catalog: FilterCatalog
  tagsByPath: Record<string, string[]>
}> {
  let cat = getFilterCatalog()
  const tagsByPath: Record<string, string[]> = {}
  for (const path of paths) {
    if (hasVideoTags(path)) {
      const stored = getVideoTags(path)
      const ids = pruneTagIds(cat, stored)
      tagsByPath[path] = ids
      if (ids.length !== stored.length) {
        setVideoTags(path, ids)
        await writeSidecarTags(path, tagRefsFromIds(cat, ids))
      }
      continue
    }
    const refs = await readSidecarTags(path)
    if (refs.length === 0) {
      tagsByPath[path] = []
      continue
    }
    const resolved = resolveTagRefs(cat, refs)
    cat = resolved.catalog
    tagsByPath[path] = resolved.tagIds
    setVideoTags(path, resolved.tagIds)
  }
  if (cat !== getFilterCatalog()) setFilterCatalog(cat)
  return { catalog: getFilterCatalog(), tagsByPath }
}
