import { useCallback, useEffect, useRef, useState } from 'react'
import { clamp } from '../lib/format'

/** 미리보기를 몇 초 간격으로 묶을지. 짧은 영상은 1초, 긴 영상도 최대 10초. */
export function previewBucket(time: number, duration: number): number {
  const step = clamp(duration / 200, 1, 10)
  return clamp(Math.round(time / step) * step, 0, Math.max(0, duration - 0.5))
}

/**
 * 탐색 바에 마우스를 올렸을 때 보여줄 썸네일.
 * FFmpeg 요청은 한 번에 하나만 보내고, 기다리는 동안 마우스가 움직이면 마지막 위치만 이어서 요청한다.
 */
export function useSeekPreview(path: string | null, duration: number, enabled: boolean) {
  const [url, setUrl] = useState<string | null>(null)
  const cache = useRef(new Map<number, string>())
  const wanted = useRef<number | null>(null)
  const inFlight = useRef(false)
  const pathRef = useRef(path)

  useEffect(() => {
    pathRef.current = path
    const urls = cache.current
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u))
      urls.clear()
      wanted.current = null
      setUrl(null)
    }
  }, [path])

  const pump = useCallback(async (): Promise<void> => {
    const file = pathRef.current
    const bucket = wanted.current
    if (inFlight.current || bucket === null || !file) return
    if (cache.current.has(bucket)) {
      setUrl(cache.current.get(bucket)!)
      return
    }
    inFlight.current = true
    try {
      const bytes = await window.api.getThumbnail(file, bucket)
      if (bytes && pathRef.current === file) {
        const u = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/jpeg' }))
        cache.current.set(bucket, u)
        if (wanted.current === bucket) setUrl(u)
      }
    } finally {
      inFlight.current = false
    }
    if (wanted.current !== null && wanted.current !== bucket) void pump()
  }, [])

  const request = useCallback(
    (time: number | null) => {
      if (!enabled || time === null || duration <= 0) {
        wanted.current = null
        return
      }
      wanted.current = previewBucket(time, duration)
      void pump()
    },
    [enabled, duration, pump]
  )

  return { url: enabled ? url : null, request }
}
