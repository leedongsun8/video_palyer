import { useEffect, useState } from 'react'

const cache = new Map<string, string | null>()
const MAX = 300

const stamp = (time: number, accurate: boolean): string => (accurate ? time.toFixed(3) : time.toFixed(1))

/** 영상 여러 지점의 미리보기 그림(data URL). 아직 없거나 실패한 지점은 빠진다 */
export function useThumbnails(path: string | null, times: number[], accurate = false): Record<number, string> {
  const [urls, setUrls] = useState<Record<number, string>>({})
  const key = times.map((t) => stamp(t, accurate)).join(',')

  useEffect(() => {
    if (!path) {
      setUrls({})
      return
    }
    let alive = true
    const collect = (): Record<number, string> => {
      const out: Record<number, string> = {}
      for (const t of times) {
        const url = cache.get(`${accurate ? 'exact' : 'fast'}|${path}|${stamp(t, accurate)}`)
        if (url) out[t] = url
      }
      return out
    }
    setUrls(collect())
    void (async () => {
      for (const t of times) {
        const k = `${accurate ? 'exact' : 'fast'}|${path}|${stamp(t, accurate)}`
        if (!cache.has(k)) {
          const bytes = await window.api.getThumbnail(path, t, accurate).catch(() => null)
          if (!bytes) continue
          let bin = ''
          for (const b of bytes) bin += String.fromCharCode(b)
          if (cache.size >= MAX) cache.delete(cache.keys().next().value!)
          cache.set(k, `data:image/jpeg;base64,${btoa(bin)}`)
        }
        if (!alive) return
        setUrls(collect())
      }
    })()
    return () => {
      alive = false
    }
    // times는 key로 비교한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key, accurate])

  return urls
}
