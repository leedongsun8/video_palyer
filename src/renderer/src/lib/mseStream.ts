import { parseFmp4Mime } from './fmp4Codec'

/** 앞으로 받아 둘 시간. 1분 점프까지 스트림을 다시 열지 않게 한다 */
const AHEAD_SEC = 80
/** 뒤로 1분 점프해도 남길 시간 */
const KEEP_BEHIND_SEC = 75

export interface MseSession {
  abort: () => void
}

/**
 * 변환/다시 담기 스트림을 MediaSource로 재생한다.
 * video.src로 바로 열면 브라우저가 약 2초만 받아 두어, 짧은 점프에도 스트림을 다시 열게 된다.
 */
export function startMsePlayback(
  video: HTMLVideoElement,
  url: string,
  duration: number,
  onError: (message: string) => void
): MseSession {
  const abort = new AbortController()
  const mediaSource = new MediaSource()
  const objectUrl = URL.createObjectURL(mediaSource)
  video.src = objectUrl

  const fail = (message: string): void => {
    if (!abort.signal.aborted) onError(message)
  }

  void run(video, mediaSource, url, duration, abort.signal).catch((e: unknown) => {
    if (abort.signal.aborted) return
    fail(e instanceof Error ? e.message : String(e))
  })

  return {
    abort: () => {
      abort.abort()
      // src는 다음 재생이 바로 바꾸므로 여기서 비우지 않는다. 비우면 붙잡아 둔 장면이 사라진다
      URL.revokeObjectURL(objectUrl)
    }
  }
}

async function run(
  video: HTMLVideoElement,
  mediaSource: MediaSource,
  url: string,
  duration: number,
  signal: AbortSignal
): Promise<void> {
  await waitFor(mediaSource, 'sourceopen', signal)
  if (signal.aborted) return
  if (duration > 0) mediaSource.duration = duration

  const response = await fetch(url, { signal })
  if (!response.ok || !response.body) throw new Error(`stream ${response.status}`)
  const reader = response.body.getReader()

  let pending = new Uint8Array()
  const readMore = async (): Promise<boolean> => {
    const { value, done } = await reader.read()
    if (done) return false
    if (!value?.length) return true
    const next = new Uint8Array(pending.length + value.length)
    next.set(pending)
    next.set(value, pending.length)
    pending = next
    return true
  }

  let mime: string | null = null
  while (!mime) {
    const parsed = parseFmp4Mime(pending)
    if (parsed.status === 'ready') mime = parsed.mime
    else if (parsed.status === 'unsupported') throw new Error('unsupported stream')
    else if (!(await readMore())) throw new Error('stream ended before init')
    if (signal.aborted) return
  }
  if (!MediaSource.isTypeSupported(mime)) throw new Error(`unsupported ${mime}`)

  const sourceBuffer = mediaSource.addSourceBuffer(mime)
  sourceBuffer.mode = 'segments'

  const append = (chunk: Uint8Array): Promise<void> =>
    new Promise((resolve, reject) => {
      const ok = (): void => {
        sourceBuffer.removeEventListener('error', bad)
        resolve()
      }
      const bad = (): void => {
        sourceBuffer.removeEventListener('updateend', ok)
        reject(new Error('append failed'))
      }
      sourceBuffer.addEventListener('updateend', ok, { once: true })
      sourceBuffer.addEventListener('error', bad, { once: true })
      const copy = new Uint8Array(chunk.byteLength)
      copy.set(chunk)
      sourceBuffer.appendBuffer(copy)
    })

  const bufferedEnd = (): number =>
    sourceBuffer.buffered.length ? sourceBuffer.buffered.end(sourceBuffer.buffered.length - 1) : 0

  let ended = false
  while (!signal.aborted) {
    if (pending.length === 0 && !ended) {
      ended = !(await readMore())
      if (signal.aborted) return
    }

    const ahead = bufferedEnd() - video.currentTime
    if (!ended && pending.length > 0 && ahead < AHEAD_SEC) {
      await evictBehind(sourceBuffer, video.currentTime)
      const chunk = pending
      pending = new Uint8Array()
      try {
        await append(chunk)
      } catch (e) {
        if (e instanceof DOMException && e.name === 'QuotaExceededError') {
          pending = chunk
          await evictBehind(sourceBuffer, video.currentTime, true)
          continue
        }
        throw e
      }
      continue
    }

    if (ended) {
      if (pending.length) {
        const chunk = pending
        pending = new Uint8Array()
        await append(chunk)
        continue
      }
      if (mediaSource.readyState === 'open') mediaSource.endOfStream()
      return
    }

    await waitForBufferNeed(video, signal)
  }
}

async function evictBehind(sourceBuffer: SourceBuffer, currentTime: number, aggressive = false): Promise<void> {
  if (!sourceBuffer.buffered.length || sourceBuffer.updating) return
  const keepFrom = Math.max(0, currentTime - (aggressive ? 8 : KEEP_BEHIND_SEC))
  const start = sourceBuffer.buffered.start(0)
  if (keepFrom - start < 2) return
  await new Promise<void>((resolve, reject) => {
    const ok = (): void => {
      sourceBuffer.removeEventListener('error', bad)
      resolve()
    }
    const bad = (): void => {
      sourceBuffer.removeEventListener('updateend', ok)
      reject(new Error('remove failed'))
    }
    sourceBuffer.addEventListener('updateend', ok, { once: true })
    sourceBuffer.addEventListener('error', bad, { once: true })
    sourceBuffer.remove(start, keepFrom)
  })
}

function waitFor(target: EventTarget, event: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      resolve()
      return
    }
    const done = (): void => {
      target.removeEventListener(event, done)
      signal.removeEventListener('abort', done)
      resolve()
    }
    target.addEventListener(event, done, { once: true })
    signal.addEventListener('abort', done, { once: true })
    void reject
  })
}

function waitForBufferNeed(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      video.removeEventListener('timeupdate', done)
      video.removeEventListener('seeked', done)
      signal.removeEventListener('abort', done)
      window.clearTimeout(timer)
      resolve()
    }
    const timer = window.setTimeout(done, 400)
    video.addEventListener('timeupdate', done)
    video.addEventListener('seeked', done)
    signal.addEventListener('abort', done, { once: true })
  })
}
