/** 영상 안의 한 지점 */
export interface Bookmark {
  id: string
  /** 초 */
  time: number
}

/** 이 시간 안에 이미 책갈피가 있으면 새로 만들지 않는다 */
export const BOOKMARK_NEAR_SECONDS = 0.5

export function sortBookmarks(list: readonly Bookmark[]): Bookmark[] {
  return [...list].sort((a, b) => a.time - b.time)
}

export function findNearbyBookmark(list: readonly Bookmark[], time: number): Bookmark | undefined {
  return list.find((b) => Math.abs(b.time - time) <= BOOKMARK_NEAR_SECONDS)
}

/** 책갈피 시간을 프레임 수만큼 옮긴다. 영상 밖으로는 나가지 않는다 */
export function shiftBookmarkTime(time: number, frames: number, fps: number, duration = 0): number {
  const rate = Number.isFinite(fps) && fps > 0 ? fps : 30
  const next = time + frames / rate
  const max = Number.isFinite(duration) && duration > 0 ? duration : next
  return Math.round(Math.min(Math.max(0, next), Math.max(0, max)) * 1000) / 1000
}

/** 저장된 값이 깨져 있어도 쓸 수 있는 항목만 남긴다 */
export function sanitizeBookmarks(raw: unknown): Bookmark[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: Bookmark[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const { id, time } = item as Partial<Bookmark>
    if (typeof id !== 'string' || !id || seen.has(id)) continue
    if (typeof time !== 'number' || !Number.isFinite(time) || time < 0) continue
    seen.add(id)
    out.push({ id, time: Math.round(time * 1000) / 1000 })
  }
  return sortBookmarks(out)
}
