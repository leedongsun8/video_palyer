import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { NO_ZOOM, clampZoom, panBy, zoomAt, type Size, type ZoomState } from '../lib/zoom'

/**
 * 영상 확대/축소와 확대한 화면 이동. enabled가 false면(영상이 없거나 소리만 있는 파일) 항상 원래 크기다.
 * resetKey가 바뀌면(다른 파일을 열면) 원래 크기로 돌아간다.
 */
export function useVideoZoom(
  stageRef: RefObject<HTMLElement | null>,
  videoRef: RefObject<HTMLVideoElement | null>,
  enabled: boolean,
  resetKey: unknown
) {
  const [zoom, setZoom] = useState<ZoomState>(NO_ZOOM)
  const zoomRef = useRef(zoom)

  const commit = useCallback((next: ZoomState): ZoomState => {
    zoomRef.current = next
    setZoom(next)
    return next
  }, [])

  const measure = useCallback((): { stage: Size; video: Size } | null => {
    const s = stageRef.current
    const v = videoRef.current
    if (!s || !v) return null
    return {
      stage: { width: s.clientWidth, height: s.clientHeight },
      video: { width: v.videoWidth, height: v.videoHeight }
    }
  }, [stageRef, videoRef])

  const update = useCallback(
    (fn: (z: ZoomState, stage: Size, video: Size) => ZoomState): ZoomState => {
      const m = measure()
      if (!enabled || !m) return zoomRef.current
      return commit(fn(zoomRef.current, m.stage, m.video))
    },
    [enabled, measure, commit]
  )

  /** 화면 좌표(clientX/Y) 지점을 기준으로 확대/축소 */
  const zoomAtPoint = useCallback(
    (factor: number, clientX: number, clientY: number) => {
      const r = stageRef.current?.getBoundingClientRect()
      if (!r) return zoomRef.current
      return update((z, s, v) => zoomAt(z, factor, clientX - r.left, clientY - r.top, s, v))
    },
    [stageRef, update]
  )

  /** 지금 보이는 화면의 가운데를 기준으로 확대/축소 */
  const zoomCenter = useCallback(
    (factor: number) => update((z, s, v) => zoomAt(z, factor, s.width / 2, s.height / 2, s, v)),
    [update]
  )

  const pan = useCallback((dx: number, dy: number) => update((z, s, v) => panBy(z, dx, dy, s, v)), [update])

  const reset = useCallback(() => commit(NO_ZOOM), [commit])

  useEffect(() => {
    commit(NO_ZOOM)
  }, [resetKey, enabled, commit])

  // 창 크기가 바뀌면 이동 범위를 다시 맞춘다
  useEffect(() => {
    const s = stageRef.current
    if (!s) return
    const ro = new ResizeObserver(() => {
      if (zoomRef.current.scale > 1) update(clampZoom)
    })
    ro.observe(s)
    return () => ro.disconnect()
  }, [stageRef, update])

  const style: CSSProperties | undefined =
    zoom.scale > 1
      ? { transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`, transformOrigin: '0 0' }
      : undefined

  return {
    zoom,
    zoomed: zoom.scale > 1,
    isZoomed: () => zoomRef.current.scale > 1,
    zoomAtPoint,
    zoomCenter,
    pan,
    reset,
    style
  }
}
