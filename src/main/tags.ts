import { existsSync, promises as fs } from 'node:fs'
import { stat } from 'node:fs/promises'
import type { FilterCatalog } from '@shared/types'
import { pruneTagIds, resolveTagRefs, type TagRef } from '@shared/filters'
import { computeFingerprint } from './fingerprint'
import {
  clearVideoTags,
  getCachedFingerprint,
  getFilterCatalog,
  getTagsByFingerprint,
  getVideoTags,
  hasVideoTags,
  setCachedFingerprints,
  setFilterCatalog,
  setTagsByFingerprint,
  type FingerprintEntry
} from './store'

/**
 * 태그는 앱 데이터 폴더에만 저장한다(영상 옆에 파일을 만들지 않는다).
 * 영상은 경로가 아니라 "내용 지문"으로 구분하므로 파일을 옮기거나 이름을 바꿔도 태그가 따라온다.
 */

/** 예전 버전이 영상 옆에 만들던 파일. 예: movie.mp4 → movie.mp4.sage-tags.json */
export function sidecarPath(videoPath: string): string {
  return `${videoPath}.sage-tags.json`
}

export function sidecarIfExists(videoPath: string): string | null {
  const p = sidecarPath(videoPath)
  return existsSync(p) ? p : null
}

async function readSidecarTags(videoPath: string): Promise<TagRef[]> {
  try {
    const data = JSON.parse(await fs.readFile(sidecarPath(videoPath), 'utf8')) as { tags?: TagRef[] }
    if (!Array.isArray(data.tags)) return []
    return data.tags.filter(
      (t): t is TagRef =>
        !!t && typeof t.filter === 'string' && typeof t.name === 'string' && !!t.filter.trim() && !!t.name.trim()
    )
  } catch {
    return []
  }
}

/** 새 방식으로 옮겨 담은 뒤 영상 옆 파일을 지운다 */
async function removeSidecar(videoPath: string): Promise<void> {
  try {
    await fs.unlink(sidecarPath(videoPath))
  } catch {
    /* 읽기 전용 폴더 등: 못 지워도 태그는 이미 앱에 있다 */
  }
}

/** 읽을 수 없는 파일(없거나 잠김)은 경로를 식별자로 쓴다 */
const fallbackFingerprint = (path: string): string =>
  `path:${process.platform === 'win32' ? path.toLowerCase() : path}`

const FINGERPRINT_CONCURRENCY = 8

/** 경로별 지문. 크기와 수정 시각이 그대로면 저장해 둔 값을 쓴다 */
async function fingerprintsOf(paths: string[]): Promise<Record<string, string>> {
  const result: Record<string, string> = {}
  const fresh: Record<string, FingerprintEntry> = {}
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < paths.length) {
      const path = paths[next++]
      const cached = getCachedFingerprint(path)
      try {
        const s = await stat(path)
        if (cached && cached.size === s.size && cached.mtime === Math.floor(s.mtimeMs)) {
          result[path] = cached.fp
          continue
        }
      } catch {
        result[path] = cached?.fp ?? fallbackFingerprint(path)
        continue
      }
      const computed = await computeFingerprint(path)
      if (!computed) {
        result[path] = cached?.fp ?? fallbackFingerprint(path)
        continue
      }
      result[path] = computed.fp
      fresh[path] = computed
    }
  }
  await Promise.all(Array.from({ length: Math.min(FINGERPRINT_CONCURRENCY, paths.length) }, worker))
  if (Object.keys(fresh).length) setCachedFingerprints(fresh)
  return result
}

export async function fingerprintOf(path: string): Promise<string> {
  return (await fingerprintsOf([path]))[path]
}

export async function getTagsForPath(path: string): Promise<string[]> {
  const fp = await fingerprintOf(path)
  return pruneTagIds(getFilterCatalog(), getTagsByFingerprint(fp) ?? [])
}

export async function assignVideoTags(path: string, tagIds: string[]): Promise<string[]> {
  const ids = pruneTagIds(getFilterCatalog(), tagIds)
  setTagsByFingerprint(await fingerprintOf(path), ids)
  return ids
}

/**
 * 목록에 있는 영상들의 태그를 읽는다.
 * 지운 태그는 빼고, 예전 방식(경로별 기록, 영상 옆 파일)으로 저장된 태그는 새 방식으로 옮긴다.
 * 영상 옆 파일은 옮긴 뒤 지운다.
 */
export async function syncTagsForPaths(paths: string[]): Promise<{
  catalog: FilterCatalog
  tagsByPath: Record<string, string[]>
}> {
  let cat = getFilterCatalog()
  const tagsByPath: Record<string, string[]> = {}
  const fps = await fingerprintsOf(paths)
  for (const path of paths) {
    const fp = fps[path]
    let stored = getTagsByFingerprint(fp)

    if (hasVideoTags(path)) {
      if (stored === undefined) {
        stored = pruneTagIds(cat, getVideoTags(path))
        setTagsByFingerprint(fp, stored)
      }
      clearVideoTags(path)
    }

    if (sidecarIfExists(path)) {
      if (stored === undefined) {
        const refs = await readSidecarTags(path)
        if (refs.length) {
          const resolved = resolveTagRefs(cat, refs)
          cat = resolved.catalog
          stored = resolved.tagIds
          setTagsByFingerprint(fp, stored)
        }
      }
      await removeSidecar(path)
    }

    const ids = pruneTagIds(cat, stored ?? [])
    if (stored && ids.length !== stored.length) setTagsByFingerprint(fp, ids)
    tagsByPath[path] = ids
  }
  if (cat !== getFilterCatalog()) setFilterCatalog(cat)
  return { catalog: getFilterCatalog(), tagsByPath }
}
