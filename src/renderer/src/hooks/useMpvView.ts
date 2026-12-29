import { useEffect, useRef, type RefObject } from 'react'
import { mpvView } from '@shared/mpv'
import type { Size, ZoomState } from '../lib/zoom'

/** 영상 영역과 확대 상태를 mpv에 맞춘다 */
export function useMpvView(stageRef: RefObject<HTMLElement | null>, video: Size, zoom: ZoomState): void {
  const latest = useRef({ video, zoom })
  latest.current = { video, zoom }
  const last = useRef('')

  const sync = useRef(() => {
    const stage = stageRef.current
    if (!stage) return
    const r = stage.getBoundingClientRect()
    const view = mpvView(
      { width: window.innerWidth, height: window.innerHeight },
      { x: r.left, y: r.top, width: r.width, height: r.height },
      latest.current.video,
      latest.current.zoom
    )
    const key = JSON.stringify(view)
    if (key === last.current) return
    last.current = key
    window.api.playerCommand({ type: 'view', view })
  }).current

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const ro = new ResizeObserver(sync)
    ro.observe(stage)
    window.addEventListener('resize', sync)
    sync()
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', sync)
      last.current = ''
    }
  }, [stageRef, sync])

  // 패널이 바뀌면 크기는 그대로이고 위치만 옮겨질 수도 있어 그릴 때마다 확인한다
  useEffect(sync)
}
