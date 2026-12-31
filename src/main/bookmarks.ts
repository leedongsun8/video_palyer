import { findNearbyBookmark, sortBookmarks, type Bookmark } from '@shared/bookmarks'
import { newId } from '@shared/filters'
import { fingerprintOf } from './tags'
import { getBookmarksByFingerprint, setBookmarksByFingerprint } from './store'

/** 책갈피는 태그와 같이 영상 지문으로 저장해서, 파일을 옮기거나 이름을 바꿔도 따라온다 */

export async function getBookmarks(path: string): Promise<Bookmark[]> {
  return getBookmarksByFingerprint(await fingerprintOf(path))
}

export async function addBookmark(path: string, time: number): Promise<Bookmark[]> {
  const fp = await fingerprintOf(path)
  const list = getBookmarksByFingerprint(fp)
  if (!Number.isFinite(time) || time < 0 || findNearbyBookmark(list, time)) return list
  const next = sortBookmarks([...list, { id: newId('bm'), time }])
  setBookmarksByFingerprint(fp, next)
  return next
}

export async function updateBookmark(path: string, id: string, time: number): Promise<Bookmark[]> {
  const fp = await fingerprintOf(path)
  const list = getBookmarksByFingerprint(fp)
  if (!Number.isFinite(time) || time < 0 || !list.some((b) => b.id === id)) return list
  const rounded = Math.round(time * 1000) / 1000
  if (findNearbyBookmark(list.filter((b) => b.id !== id), rounded)) return list
  const next = sortBookmarks(list.map((b) => (b.id === id ? { ...b, time: rounded } : b)))
  setBookmarksByFingerprint(fp, next)
  return next
}

export async function removeBookmark(path: string, id: string): Promise<Bookmark[]> {
  const fp = await fingerprintOf(path)
  const next = getBookmarksByFingerprint(fp).filter((b) => b.id !== id)
  setBookmarksByFingerprint(fp, next)
  return next
}

/** 여러 영상의 책갈피를 한 번에. 책갈피가 없는 영상은 빠진다 */
export async function getBookmarksForPaths(paths: string[]): Promise<Record<string, Bookmark[]>> {
  const out: Record<string, Bookmark[]> = {}
  for (const path of paths) {
    const list = await getBookmarks(path)
    if (list.length) out[path] = list
  }
  return out
}
