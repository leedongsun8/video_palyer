import type { PlaybackMode } from './types'

export const VIDEO_EXTENSIONS = [
  'mp4', 'm4v', 'mkv', 'webm', 'avi', 'mov', 'wmv', 'flv', 'ts', 'm2ts', 'mts',
  'mpg', 'mpeg', '3gp', 'ogv'
]

export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'flac', 'wav', 'ogg', 'opus', 'aac', 'wma']

export const MEDIA_EXTENSIONS = [...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS]

export const SUBTITLE_EXTENSIONS = ['smi', 'srt', 'vtt', 'ass', 'ssa']

export function extOf(path: string): string {
  const m = /\.([^./\\]+)$/.exec(path)
  return m ? m[1].toLowerCase() : ''
}

export function isMediaPath(path: string): boolean {
  return MEDIA_EXTENSIONS.includes(extOf(path))
}

export function isSubtitlePath(path: string): boolean {
  return SUBTITLE_EXTENSIONS.includes(extOf(path))
}

/** Chromium(Electron)이 직접 디코딩할 수 있는 코덱/컨테이너 */
const DIRECT_VIDEO = ['h264', 'vp8', 'vp9', 'av1', 'hevc']
const DIRECT_AUDIO = ['aac', 'mp3', 'opus', 'vorbis', 'flac']
const DIRECT_CONTAINERS = ['mov', 'mp4', 'm4a', 'matroska', 'webm', 'ogg', 'mp3', 'flac', 'wav']
/** 재인코딩 없이 fragmented MP4로 옮겨 담을 수 있는 영상 코덱 */
const REMUXABLE_VIDEO = ['h264', 'hevc', 'av1', 'vp9']

export interface ModeInput {
  /** ffprobe format_name (예: "mov,mp4,m4a,3gp,3g2,mj2") */
  container: string
  videoCodec?: string
  audioCodec?: string
}

export function decidePlaybackMode({ container, videoCodec, audioCodec }: ModeInput): PlaybackMode {
  const containerOk = container.split(',').some((c) => DIRECT_CONTAINERS.includes(c))
  const videoOk = !videoCodec || DIRECT_VIDEO.includes(videoCodec)
  const audioOk = !audioCodec || DIRECT_AUDIO.includes(audioCodec)
  // pcm은 wav 컨테이너에서만 직접 재생된다
  const wavPcm = container === 'wav' && !!audioCodec?.startsWith('pcm_')

  if (containerOk && videoOk && (audioOk || wavPcm)) return 'direct'
  if (!videoCodec || REMUXABLE_VIDEO.includes(videoCodec)) return 'remux'
  return 'transcode'
}

/** 현재 방식이 실패했을 때 다음으로 시도할 방식 */
export function fallbackMode(mode: PlaybackMode, videoCodec?: string): PlaybackMode | null {
  if (mode === 'direct') {
    return !videoCodec || REMUXABLE_VIDEO.includes(videoCodec) ? 'remux' : 'transcode'
  }
  if (mode === 'remux') return 'transcode'
  return null
}

export function canRemux(videoCodec?: string): boolean {
  return !videoCodec || REMUXABLE_VIDEO.includes(videoCodec)
}

/** ffprobe의 "30000/1001" 같은 프레임 속도를 숫자로. 알 수 없으면 undefined */
export function parseFrameRate(...rates: (string | undefined)[]): number | undefined {
  for (const rate of rates) {
    if (!rate) continue
    const [n, d = '1'] = rate.split('/')
    const fps = Number(n) / Number(d)
    if (Number.isFinite(fps) && fps > 1 && fps <= 1000) return fps
  }
  return undefined
}
