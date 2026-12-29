import { useEffect, useRef } from 'react'
import type { ZoomState } from '../lib/zoom'
import type { Player } from './usePlayer'

/** E2E 테스트에서만 재생 상태를 읽고 조작할 수 있게 window.__player를 연다 */
export function useTestPlayer(player: Player, volume: number, zoom: ZoomState): void {
  const latest = useRef({ player, volume, zoom })
  latest.current = { player, volume, zoom }

  useEffect(() => {
    if (!window.api.testMode) return
    const p = (): Player => latest.current.player
    const handle = {
      get currentTime() {
        return p().getTime()
      },
      set currentTime(time: number) {
        p().seek(time)
      },
      get paused() {
        return p().isPaused()
      },
      pause: () => p().setPausedTo(true),
      play: () => p().setPausedTo(false),
      get src() {
        return p().info?.path ?? ''
      },
      get videoWidth() {
        return p().videoSize.width
      },
      get videoHeight() {
        return p().videoSize.height
      },
      get playbackRate() {
        return p().rate
      },
      get audioIndex() {
        return p().audioIndex
      },
      get volume() {
        return latest.current.volume
      },
      get zoom() {
        return latest.current.zoom
      }
    }
    const w = window as unknown as { __player?: typeof handle }
    w.__player = handle
    return () => {
      delete w.__player
    }
  }, [])
}
