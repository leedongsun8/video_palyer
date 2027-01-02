import { extOf } from '@shared/formats'
import { runFfmpegBinary, runFfmpegCapture, runFfprobe } from './ffmpeg'

const WIDTH = 320
const MAX_CACHE = 400
const ACCURATE_TIMEOUT = 12000
const FAST_TIMEOUT = 5000
/** TS 장면이 요청 시각과 같다고 볼 허용 오차(초). 한 프레임보다 작게 둔다 */
const TS_LATE_SEC = 0.04

const cache = new Map<string, Uint8Array>()
const inflight = new Map<string, Promise<Uint8Array | null>>()
const holds = new Map<string, Set<string>>()

interface AccurateJob {
  key: string
  path: string
  time: number
  waiters: number
  abort: AbortController
  started: boolean
  promise: Promise<Uint8Array | null>
  resolve: (value: Uint8Array | null) => void
}

const accurateJobs = new Map<string, AccurateJob>()
const accurateQueue: AccurateJob[] = []
let pumping = false

function thumbnailKey(path: string, time: number, accurate: boolean): string {
  return `${accurate ? 'exact' : 'fast'}|${path}|${accurate ? time.toFixed(3) : time.toFixed(1)}`
}

function isTransportStream(path: string): boolean {
  const ext = extOf(path)
  return ext === 'ts' || ext === 'm2ts'
}

function waiterCount(key: string): number {
  return holds.get(key)?.size ?? 0
}

function retain(key: string, token: string): void {
  let set = holds.get(key)
  if (!set) {
    set = new Set()
    holds.set(key, set)
  }
  set.add(token)
  const job = accurateJobs.get(key)
  if (job) job.waiters = set.size
}

function drop(key: string, token: string): void {
  const set = holds.get(key)
  if (!set?.has(token)) return
  set.delete(token)
  if (set.size === 0) holds.delete(key)
  const job = accurateJobs.get(key)
  if (!job) return
  job.waiters = set.size
  if (job.waiters > 0) return
  job.abort.abort()
  if (!job.started) {
    const idx = accurateQueue.indexOf(job)
    if (idx >= 0) accurateQueue.splice(idx, 1)
    accurateJobs.delete(key)
    inflight.delete(key)
    job.resolve(null)
  }
}

function remember(key: string, bytes: Uint8Array): void {
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!)
  cache.set(key, bytes)
}

function fastArgs(path: string, time: number): string[] {
  return [
    '-hide_banner', '-loglevel', 'error', '-nostdin',
    '-skip_frame', 'nokey', '-ss', time.toFixed(2), '-i', path,
    '-map', '0:V:0', '-frames:v', '1', '-vf', `scale=${WIDTH}:-2`,
    '-c:v', 'mjpeg', '-q:v', '5', '-f', 'image2pipe', 'pipe:1'
  ]
}

function accurateSeekArgs(path: string, time: number, vf: string, loglevel: string, copyts = false): string[] {
  return [
    '-hide_banner', '-loglevel', loglevel, '-nostdin',
    ...(copyts ? ['-copyts'] : []),
    '-ss', time.toFixed(3), '-i', path,
    '-map', '0:V:0', '-frames:v', '1', '-vf', vf,
    '-c:v', 'mjpeg', '-q:v', '5', '-f', 'image2pipe', 'pipe:1'
  ]
}

function accurateCorrectArgs(path: string, start: number, skip: number): string[] {
  // 출력 -ss는 showinfo가 키프레임을 먼저 보게 해서, 목표 시각은 select로 고른다
  return [
    '-hide_banner', '-loglevel', 'info', '-nostdin',
    '-ss', start.toFixed(6), '-i', path,
    '-map', '0:V:0', '-frames:v', '1',
    '-vf', `select='gte(t,${skip.toFixed(6)})',scale=${WIDTH}:-2,showinfo`,
    '-c:v', 'mjpeg', '-q:v', '5', '-f', 'image2pipe', 'pipe:1'
  ]
}

/** 목표 시각보다 앞선 마지막 키프레임. 없으면 첫 키프레임 */
export function previousKeyframe(keys: number[], target: number): number | null {
  if (keys.length === 0) return null
  let prev = keys[0]!
  for (const key of keys) {
    if (key <= target + 0.001) prev = key
    else break
  }
  return prev
}

async function probeTsIndex(path: string): Promise<{ start: number; keys: number[] } | null> {
  try {
    const text = await runFfprobe([
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'format=start_time:packet=pts_time,flags',
      '-show_packets', '-of', 'json', path
    ])
    const data = JSON.parse(text) as {
      format?: { start_time?: string }
      packets?: { pts_time?: string; flags?: string }[]
    }
    const packets = data.packets ?? []
    const keys = packets
      .filter((p) => (p.flags ?? '').includes('K') && p.pts_time !== undefined)
      .map((p) => Number(p.pts_time))
      .filter((n) => Number.isFinite(n))
    const startRaw = Number(data.format?.start_time)
    const firstPts = packets.map((p) => Number(p.pts_time)).find((n) => Number.isFinite(n))
    const start = Number.isFinite(startRaw) ? startRaw : firstPts
    if (start === undefined || keys.length === 0) return null
    return { start, keys }
  } catch {
    return null
  }
}

function firstShowinfoPts(stderr: string): number | null {
  const m = /pts_time:\s*([0-9.]+)/.exec(stderr)
  if (!m) return null
  const pts = Number(m[1])
  return Number.isFinite(pts) ? pts : null
}

function jpegOrNull(buf: Buffer): Uint8Array | null {
  return buf.length > 0 ? new Uint8Array(buf) : null
}

async function extractFast(path: string, time: number, signal?: AbortSignal): Promise<Uint8Array | null> {
  try {
    return jpegOrNull(await runFfmpegBinary(fastArgs(path, time), FAST_TIMEOUT, true, signal))
  } catch {
    return null
  }
}

async function extractAccurateFrame(
  path: string,
  time: number,
  signal: AbortSignal,
  copyts = false
): Promise<{ bytes: Uint8Array; pts: number | null } | null> {
  const ts = isTransportStream(path)
  const vf = ts ? `scale=${WIDTH}:-2,showinfo` : `scale=${WIDTH}:-2`
  const loglevel = ts ? 'info' : 'error'
  try {
    const { stdout, stderr } = await runFfmpegCapture(
      accurateSeekArgs(path, time, vf, loglevel, copyts),
      ACCURATE_TIMEOUT,
      true,
      signal
    )
    const bytes = jpegOrNull(stdout)
    if (!bytes) return null
    return { bytes, pts: ts ? firstShowinfoPts(stderr) : 0 }
  } catch {
    return null
  }
}

async function extractTsFromKeyframe(
  path: string,
  time: number,
  start: number,
  keyPts: number,
  signal: AbortSignal
): Promise<{ bytes: Uint8Array; pts: number | null } | null> {
  const keyPlay = Math.max(0, keyPts - start)
  const skip = Math.max(0, time - keyPlay)
  try {
    const { stdout, stderr } = await runFfmpegCapture(
      accurateCorrectArgs(path, keyPlay, skip),
      ACCURATE_TIMEOUT,
      true,
      signal
    )
    const bytes = jpegOrNull(stdout)
    if (!bytes) return null
    return { bytes, pts: firstShowinfoPts(stderr) }
  } catch {
    return null
  }
}

function tsPtsMatches(pts: number | null, start: number, time: number): boolean {
  return pts !== null && Math.abs(pts - (start + time)) <= TS_LATE_SEC
}

async function extractAccurate(job: AccurateJob): Promise<Uint8Array | null> {
  const { path, time, abort } = job
  if (!isTransportStream(path)) {
    const frame = await extractAccurateFrame(path, time, abort.signal)
    if (abort.signal.aborted) return null
    if (frame) return frame.bytes
    return extractFast(path, time, abort.signal)
  }

  const index = await probeTsIndex(path)
  if (abort.signal.aborted) return null
  const frame = await extractAccurateFrame(path, time, abort.signal, true)
  if (abort.signal.aborted) return null
  if (frame && index && tsPtsMatches(frame.pts, index.start, time)) return frame.bytes

  if (index) {
    const key = previousKeyframe(index.keys, index.start + time)
    if (key !== null) {
      const corrected = await extractTsFromKeyframe(path, time, index.start, key, abort.signal)
      if (abort.signal.aborted) return null
      const skip = Math.max(0, time - Math.max(0, key - index.start))
      if (corrected && corrected.pts !== null && Math.abs(corrected.pts - skip) <= TS_LATE_SEC) return corrected.bytes
    }
  }
  if (abort.signal.aborted) return null
  return extractFast(path, time, abort.signal)
}

async function pumpAccurate(): Promise<void> {
  if (pumping) return
  pumping = true
  try {
    while (accurateQueue.length > 0) {
      const job = accurateQueue.shift()!
      job.waiters = waiterCount(job.key)
      if (job.waiters <= 0) {
        accurateJobs.delete(job.key)
        inflight.delete(job.key)
        holds.delete(job.key)
        job.resolve(null)
        continue
      }
      job.started = true
      let bytes: Uint8Array | null = null
      try {
        bytes = await extractAccurate(job)
      } catch {
        bytes = null
      }
      job.waiters = waiterCount(job.key)
      if (bytes && job.waiters > 0) remember(job.key, bytes)
      accurateJobs.delete(job.key)
      inflight.delete(job.key)
      holds.delete(job.key)
      job.resolve(job.waiters > 0 ? bytes : null)
    }
  } finally {
    pumping = false
  }
}

/**
 * 미리보기 JPEG 한 장.
 * 기본은 키프레임만 디코딩해서 빠르다 (가리킨 시점보다 조금 앞선 장면일 수 있음).
 * accurate면 요청한 시각으로 바로 건너뛰어 그 장면의 프레임을 꺼낸다.
 * token이 있으면 같은 그림을 기다리는 쪽이 모두 놓을 때까지 작업을 유지한다.
 */
export async function getThumbnail(
  path: string,
  time: number,
  accurate = false,
  token?: string
): Promise<Uint8Array | null> {
  const key = thumbnailKey(path, time, accurate)
  const hit = cache.get(key)
  if (hit) return hit

  if (!accurate) {
    const pending = inflight.get(key)
    if (pending) return pending
    const job = extractFast(path, time).then((bytes) => {
      if (bytes) remember(key, bytes)
      return bytes
    })
    inflight.set(key, job)
    try {
      return await job
    } finally {
      inflight.delete(key)
    }
  }

  if (token) retain(key, token)

  const existing = accurateJobs.get(key)
  if (existing) {
    existing.waiters = waiterCount(key)
    return existing.promise
  }

  let resolve!: (value: Uint8Array | null) => void
  const promise = new Promise<Uint8Array | null>((res) => {
    resolve = res
  })
  const job: AccurateJob = {
    key,
    path,
    time,
    waiters: Math.max(1, waiterCount(key)),
    abort: new AbortController(),
    started: false,
    promise,
    resolve
  }
  accurateJobs.set(key, job)
  inflight.set(key, promise)
  accurateQueue.push(job)
  void pumpAccurate()
  return promise
}

/** 화면에서 빠진 책갈피의 정확한 그림 요청을 놓는다. 같은 그림을 기다리는 카드가 있으면 유지한다. */
export function releaseThumbnail(path: string, time: number, accurate = false, token?: string): void {
  if (!accurate || !token) return
  drop(thumbnailKey(path, time, true), token)
}

/** 단위 검사용. 캐시와 대기열을 비운다 */
export function resetThumbnailsForTests(): void {
  for (const job of accurateJobs.values()) {
    job.abort.abort()
    job.resolve(null)
  }
  accurateJobs.clear()
  accurateQueue.length = 0
  inflight.clear()
  cache.clear()
  holds.clear()
  pumping = false
}
