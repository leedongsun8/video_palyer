import { MEDIA_SCHEME } from './ipc'
import type { PlaybackMode } from './types'

export interface StreamParams {
  path: string
  mode: PlaybackMode
  /** remux/transcode 시작 위치(초) */
  start?: number
  /** 오디오 스트림 번호 */
  audio?: number
}

export function buildMediaUrl({ path, mode, start = 0, audio = 0 }: StreamParams): string {
  const q = new URLSearchParams({ path })
  if (mode === 'direct') return `${MEDIA_SCHEME}://direct/?${q}`
  q.set('mode', mode)
  q.set('start', start.toFixed(3))
  q.set('audio', String(audio))
  return `${MEDIA_SCHEME}://stream/?${q}`
}
