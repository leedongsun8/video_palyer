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

export async function removeBookmark(path: string, id: string): Promise<Bookmark[]> {
  const fp = await fingerprintOf(path)
  const next = getBookmarksByFingerprint(fp).filter((b) => b.id !== id)
  setBookmarksByFingerprint(fp, next)
  return next
}
