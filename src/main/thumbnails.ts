import { runFfmpegBinary } from './ffmpeg'

const WIDTH = 320
const MAX_CACHE = 400
const cache = new Map<string, Uint8Array>()
const inflight = new Map<string, Promise<Uint8Array | null>>()
let accurateTail: Promise<void> = Promise.resolve()

function enqueueAccurate<T>(fn: () => Promise<T>): Promise<T> {
  const run = accurateTail.then(fn, fn)
  accurateTail = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

/**
 * 미리보기 JPEG 한 장.
 * 기본은 키프레임만 디코딩해서 빠르다 (가리킨 시점보다 조금 앞선 장면일 수 있음).
 * accurate면 요청한 시각의 프레임을 꺼낸다.
 */
export async function getThumbnail(path: string, time: number, accurate = false): Promise<Uint8Array | null> {
  const key = `${accurate ? 'exact' : 'fast'}|${path}|${accurate ? time.toFixed(3) : time.toFixed(1)}`
  const hit = cache.get(key)
  if (hit) return hit
  const pending = inflight.get(key)
  if (pending) return pending
  const job = extractThumbnail(path, time, accurate, key)
  inflight.set(key, job)
  try {
    return await job
  } finally {
    inflight.delete(key)
  }
}

async function extractThumbnail(path: string, time: number, accurate: boolean, key: string): Promise<Uint8Array | null> {
  const args = accurate
    ? [
        '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-i', path, '-ss', time.toFixed(3),
        '-map', '0:V:0', '-frames:v', '1', '-vf', `scale=${WIDTH}:-2`,
        '-c:v', 'mjpeg', '-q:v', '5', '-f', 'image2pipe', 'pipe:1'
      ]
    : [
        '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-skip_frame', 'nokey', '-ss', time.toFixed(2), '-i', path,
        '-map', '0:V:0', '-frames:v', '1', '-vf', `scale=${WIDTH}:-2`,
        '-c:v', 'mjpeg', '-q:v', '5', '-f', 'image2pipe', 'pipe:1'
      ]
  try {
    const jpeg = accurate
      ? await enqueueAccurate(() => runFfmpegBinary(args, 12000, true))
      : await runFfmpegBinary(args, 5000, true)
    if (jpeg.length === 0) return null
    const bytes = new Uint8Array(jpeg)
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!)
    cache.set(key, bytes)
    return bytes
  } catch {
    return null
  }
}
