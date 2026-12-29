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
