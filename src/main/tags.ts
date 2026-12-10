import { existsSync, promises as fs } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { FilterCatalog, TagDef } from '@shared/types'
import { findTagByName, newId } from '@shared/filters'

/** 영상 옆 태그 파일. 예: movie.mp4 → movie.mp4.sage-tags.json */
export function sidecarPath(videoPath: string): string {
  return `${videoPath}.sage-tags.json`
}

interface SidecarFile {
  tags: string[]
}

export async function readSidecarTagNames(videoPath: string): Promise<string[]> {
  const file = sidecarPath(videoPath)
  if (!existsSync(file)) return []
  try {
    const data = JSON.parse(await fs.readFile(file, 'utf8')) as SidecarFile
    return Array.isArray(data.tags)
      ? data.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : []
  } catch {
    return []
  }
}

export async function writeSidecarTagNames(videoPath: string, names: string[]): Promise<void> {
  const file = sidecarPath(videoPath)
  const unique = [...new Set(names.map((n) => n.trim()).filter(Boolean))]
  if (unique.length === 0) {
    if (existsSync(file)) await fs.unlink(file)
    return
  }
  const tmp = file + '.tmp'
  await fs.writeFile(tmp, JSON.stringify({ tags: unique }, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

/**
 * 사이드카 태그 이름을 카탈로그 id로 맞춘다.
 * 없는 이름은 카탈로그에 태그를 새로 만든다.
 */
export function resolveTagNames(
  catalog: FilterCatalog,
  names: string[]
): { catalog: FilterCatalog; tagIds: string[] } {
  let tags = [...catalog.tags]
  const ids: string[] = []
  for (const raw of names) {
    const name = raw.trim()
    if (!name) continue
    let tag = findTagByName(tags, name)
    if (!tag) {
      tag = { id: newId('tag'), name }
      tags = [...tags, tag]
    }
    if (!ids.includes(tag.id)) ids.push(tag.id)
  }
  return {
    catalog: tags === catalog.tags ? catalog : { ...catalog, tags },
    tagIds: ids
  }
}

export function tagNamesFromIds(tags: readonly TagDef[], ids: readonly string[]): string[] {
  const map = new Map(tags.map((t) => [t.id, t.name]))
  return ids.map((id) => map.get(id)).filter((n): n is string => !!n)
}

/** 휴지통으로 보낼 때 사이드카도 같이 지울 경로 */
export function sidecarIfExists(videoPath: string): string | null {
  const p = sidecarPath(videoPath)
  return existsSync(p) ? p : null
}

/** 디버그/표시용 — 사이드카가 영상과 같은 폴더에 있는지 */
export function sidecarLabel(videoPath: string): string {
  return join(dirname(videoPath), basename(sidecarPath(videoPath)))
}

import {
  getFilterCatalog,
  getVideoTags,
  setFilterCatalog,
  setVideoTags
} from './store'

/** 앱 저장 + 영상 옆 사이드카에 같이 기록 */
export async function assignVideoTags(path: string, tagIds: string[]): Promise<string[]> {
  const unique = [...new Set(tagIds)]
  setVideoTags(path, unique)
  const names = tagNamesFromIds(getFilterCatalog().tags, unique)
  await writeSidecarTagNames(path, names)
  return unique
}

/**
 * 목록에 있는 영상들의 태그를 앱 저장과 사이드카에서 읽어 합친다.
 * 사이드카에만 있는 태그 이름은 카탈로그에 새로 만든다.
 */
export async function syncTagsForPaths(paths: string[]): Promise<{
  catalog: FilterCatalog
  tagsByPath: Record<string, string[]>
}> {
  let cat = getFilterCatalog()
  const tagsByPath: Record<string, string[]> = {}
  for (const path of paths) {
    const fromApp = getVideoTags(path)
    const fromFile = await readSidecarTagNames(path)
    let ids = [...fromApp]
    if (fromFile.length) {
      const resolved = resolveTagNames(cat, fromFile)
      cat = resolved.catalog
      for (const id of resolved.tagIds) if (!ids.includes(id)) ids.push(id)
    }
    tagsByPath[path] = ids
    if (ids.length !== fromApp.length || ids.some((id, i) => id !== fromApp[i])) {
      setVideoTags(path, ids)
      // 앱에만 있던 것도 사이드카에 맞춰 둔다
      await writeSidecarTagNames(path, tagNamesFromIds(cat.tags, ids))
    }
  }
  if (cat !== getFilterCatalog()) setFilterCatalog(cat)
  return { catalog: getFilterCatalog(), tagsByPath }
}
