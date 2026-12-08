export type PlaybackMode = 'direct' | 'remux' | 'transcode'

export interface AudioTrackInfo {
  /** 오디오 스트림 중 몇 번째인지 (ffmpeg `0:a:N` 의 N) */
  index: number
  codec: string
  language?: string
  title?: string
  channels?: number
}

export interface SubtitleTrackInfo {
  /** 자막 스트림 중 몇 번째인지 (ffmpeg `0:s:N` 의 N) */
  index: number
  codec: string
  language?: string
  title?: string
  /** 텍스트 자막이면 추출 가능, PGS 같은 이미지 자막은 불가 */
  extractable: boolean
}

export interface MediaInfo {
  path: string
  name: string
  duration: number
  container: string
  videoCodec?: string
  width?: number
  height?: number
  audioTracks: AudioTrackInfo[]
  subtitleTracks: SubtitleTrackInfo[]
  /** 처음 시도할 재생 방식 */
  mode: PlaybackMode
}

export interface SubtitleFile {
  /** 자막 원본 텍스트 (인코딩 변환 완료) */
  content: string
  /** srt, smi, vtt, ass, ssa */
  format: string
  label: string
}

export interface ResumeEntry {
  position: number
  duration: number
  updatedAt: number
}

export type Language = 'ko' | 'en'
export type RepeatMode = 'none' | 'all' | 'one'

export interface Settings {
  volume: number
  muted: boolean
  language: Language | null
  playlistOpen: boolean
  repeat: RepeatMode
  subtitleFontSize: number
}

export type UpdateStatus =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'available'; version: string }
  | { state: 'not-available' }
  | { state: 'downloading'; percent: number }
  | { state: 'downloaded'; version: string }
  | { state: 'error'; message: string }
  | { state: 'disabled' }
