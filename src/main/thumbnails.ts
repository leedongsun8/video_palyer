import { runFfmpegBinary } from './ffmpeg'

const WIDTH = 320
const MAX_CACHE = 400
const cache = new Map<string, Uint8Array>()

/**
 * 탐색 바 미리보기용 JPEG 한 장.
 * 키프레임만 디코딩해서 정확한 프레임보다 3~5배 빠르다 (가리킨 시점보다 조금 앞선 장면일 수 있음).
 */
export async function getThumbnail(path: string, time: number): Promise<Uint8Array | null> {
  const key = `${path}|${time.toFixed(1)}`
  const hit = cache.get(key)
  if (hit) return hit
  try {
    const jpeg = await runFfmpegBinary(
      [
        '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-skip_frame', 'nokey', '-ss', time.toFixed(2), '-i', path,
        '-map', '0:V:0', '-frames:v', '1', '-vf', `scale=${WIDTH}:-2`,
        '-c:v', 'mjpeg', '-q:v', '5', '-f', 'image2pipe', 'pipe:1'
      ],
      5000,
      true
    )
    if (jpeg.length === 0) return null
    const bytes = new Uint8Array(jpeg)
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!)
    cache.set(key, bytes)
    return bytes
  } catch {
    return null
  }
}
