import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { canRemux, fallbackMode } from '@shared/formats'
import { buildMediaUrl } from '@shared/media-url'
import type { MediaInfo, PlaybackMode } from '@shared/types'
import { HOLD_FRAME_EVENT } from '../components/SeekFreeze'
import { clamp } from '../lib/format'
import { startMsePlayback, type MseSession } from '../lib/mseStream'

export interface PlayerCallbacks {
  onEnded: () => void
  onFallback: () => void
  onError: (message: string) => void
}

/**
 * <video> 하나로 세 가지 재생 방식을 다룬다.
 * - direct: 파일을 그대로 재생 (탐색은 브라우저가 처리)
 * - remux/transcode: ffmpeg 스트림. 스트림은 `start` 초부터 시작하므로
 *   실제 재생 위치 = start + video.currentTime 이고, 탐색할 때마다 스트림을 새로 연다.
 */
export function usePlayer(videoRef: RefObject<HTMLVideoElement | null>, callbacks: PlayerCallbacks) {
  const [info, setInfo] = useState<MediaInfo | null>(null)
  const [mode, setMode] = useState<PlaybackMode>('direct')
  const [audioIndex, setAudioIndex] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [bufferedEnd, setBufferedEnd] = useState(0)
  const [paused, setPaused] = useState(true)
  const [loading, setLoading] = useState(false)
  /** 탐색 중. 이때는 이전 장면을 붙잡아 두고 로딩 아이콘을 늦게 띄운다 */
  const [seeking, setSeeking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rate, setRateState] = useState(1)

  const infoRef = useRef<MediaInfo | null>(null)
  const modeRef = useRef<PlaybackMode>('direct')
  const startRef = useRef(0)
  const audioRef = useRef(0)
  const pendingSeekRef = useRef<number | null>(null)
  const loadIdRef = useRef(0)
  /** 사용자가 재생을 원하는지. src를 바꿀 때 생기는 pause 이벤트와 구분하기 위해 따로 둔다. */
  const playIntentRef = useRef(false)
  const switchingRef = useRef(false)
  const loadingTimer = useRef<number | null>(null)
  /** 탐색이 이 시간 안에 끝나면 로딩 아이콘을 띄우지 않는다 */
  const SEEK_SPINNER_DELAY = 1200
  const mseRef = useRef<MseSession | null>(null)

  const clearLoadingTimer = (): void => {
    if (loadingTimer.current !== null) window.clearTimeout(loadingTimer.current)
    loadingTimer.current = null
  }
  const callbacksRef = useRef(callbacks)
  callbacksRef.current = callbacks

  const getTime = useCallback((): number => {
    const v = videoRef.current
    if (!v) return 0
    if (pendingSeekRef.current !== null) return pendingSeekRef.current
    return modeRef.current === 'direct' ? v.currentTime : startRef.current + v.currentTime
  }, [videoRef])

  const stopMse = (): void => {
    mseRef.current?.abort()
    mseRef.current = null
  }

  const open = useCallback(
    (media: MediaInfo, nextMode: PlaybackMode, startAt: number, audio: number, autoplay: boolean) => {
      const v = videoRef.current
      if (!v) return
      const keepFrame = v.videoWidth > 0
      modeRef.current = nextMode
      audioRef.current = audio
      setMode(nextMode)
      setAudioIndex(audio)
      setError(null)
      if (keepFrame) {
        // 점프·트랙 전환 때는 이전 장면을 붙잡고, 로딩 아이콘은 오래 걸릴 때만 띄운다
        v.dispatchEvent(new Event(HOLD_FRAME_EVENT))
        setSeeking(true)
        setLoading(false)
        clearLoadingTimer()
        loadingTimer.current = window.setTimeout(() => {
          loadingTimer.current = null
          setLoading(true)
        }, SEEK_SPINNER_DELAY)
      } else {
        setLoading(true)
        setSeeking(false)
      }
      if (nextMode === 'direct') {
        startRef.current = 0
        pendingSeekRef.current = startAt > 0 ? startAt : null
      } else {
        startRef.current = startAt
        pendingSeekRef.current = null
      }
      setCurrentTime(startAt)
      setBufferedEnd(startAt)
      playIntentRef.current = autoplay
      switchingRef.current = true
      v.autoplay = autoplay
      const url = buildMediaUrl({ path: media.path, mode: nextMode, start: startAt, audio })
      v.dataset.mediaUrl = url
      stopMse()
      if (nextMode === 'direct') {
        v.src = url
        v.load()
        return
      }
      // 스트림을 바로 열면 브라우저가 앞을 조금밖에 받지 않아, 짧은 점프에도 다시 열게 된다
      const remain = media.duration > 0 ? Math.max(0.1, media.duration - startAt) : 0
      mseRef.current = startMsePlayback(v, url, remain, () => {
        mseRef.current = null
        v.src = url
        v.load()
      })
    },
    [videoRef]
  )

  const load = useCallback(
    async (path: string, startAt = 0, autoplay = true): Promise<MediaInfo | null> => {
      const id = ++loadIdRef.current
      setLoading(true)
      setError(null)
      try {
        const media = await window.api.probe(path)
        if (id !== loadIdRef.current) return null
        infoRef.current = media
        setInfo(media)
        setDuration(media.duration)
        open(media, media.mode, startAt, 0, autoplay)
        return media
      } catch (e) {
        if (id !== loadIdRef.current) return null
        setLoading(false)
        const message = e instanceof Error ? e.message : String(e)
        setError(message)
        callbacksRef.current.onError(message)
        return null
      }
    },
    [open]
  )

  const unload = useCallback(() => {
    loadIdRef.current++
    const v = videoRef.current
    infoRef.current = null
    setInfo(null)
    setCurrentTime(0)
    setDuration(0)
    setLoading(false)
    setSeeking(false)
    setError(null)
    stopMse()
    if (v) {
      delete v.dataset.mediaUrl
      v.removeAttribute('src')
      v.load()
    }
  }, [videoRef])

  const seek = useCallback(
    (time: number) => {
      const v = videoRef.current
      const media = infoRef.current
      if (!v || !media) return
      const total = media.duration || v.duration || 0
      const t = clamp(time, 0, Math.max(0, total - 0.5))
      setCurrentTime(t)
      if (modeRef.current === 'direct') {
        setSeeking(true)
        if (pendingSeekRef.current !== null) pendingSeekRef.current = t
        else v.currentTime = t
        return
      }
      // 이미 받아둔 구간이면 스트림을 다시 열지 않는다
      const rel = t - startRef.current
      if (inBufferedRange(v, rel)) {
        setSeeking(true)
        v.currentTime = rel
        return
      }
      open(media, modeRef.current, t, audioRef.current, playIntentRef.current)
    },
    [videoRef, open]
  )

  const togglePlay = useCallback(() => {
    const v = videoRef.current
    if (!v || !infoRef.current) return
    if (v.paused) {
      playIntentRef.current = true
      void v.play().catch(() => undefined)
    } else {
      playIntentRef.current = false
      v.autoplay = false
      v.pause()
    }
  }, [videoRef])

  const setRate = useCallback(
    (r: number) => {
      const v = videoRef.current
      const next = Math.round(clamp(r, 0.25, 4) * 100) / 100
      setRateState(next)
      if (v) {
        v.defaultPlaybackRate = next
        v.playbackRate = next
      }
    },
    [videoRef]
  )

  const selectAudio = useCallback(
    (index: number) => {
      const v = videoRef.current
      const media = infoRef.current
      if (!v || !media || index === audioRef.current) return
      // direct 재생은 첫 번째 오디오만 나오므로 다른 트랙은 스트림으로 연다
      let nextMode = modeRef.current
      if (index !== 0 && nextMode === 'direct') {
        nextMode = canRemux(media.videoCodec) ? 'remux' : 'transcode'
      } else if (index === 0 && media.mode === 'direct') {
        nextMode = 'direct'
      }
      open(media, nextMode, getTime(), index, playIntentRef.current)
    },
    [videoRef, open, getTime]
  )

  useEffect(() => {
    const v = videoRef.current
    if (!v) return

    const tryFallback = (): boolean => {
      const media = infoRef.current
      if (!media) return false
      const next = fallbackMode(modeRef.current, media.videoCodec)
      if (!next) return false
      callbacksRef.current.onFallback()
      open(media, next, getTime(), audioRef.current, playIntentRef.current)
      return true
    }

    const onLoadedMetadata = (): void => {
      switchingRef.current = false
      const media = infoRef.current
      // 코덱을 지원하지 않으면 오류 없이 소리만 나는 경우가 있다
      if (media?.videoCodec && v.videoWidth === 0 && media.width && tryFallback()) return
      if (pendingSeekRef.current !== null) {
        v.currentTime = pendingSeekRef.current
        pendingSeekRef.current = null
      }
      if (modeRef.current === 'direct' && Number.isFinite(v.duration) && v.duration > 0) {
        setDuration(v.duration)
      }
    }
    const onTimeUpdate = (): void => setCurrentTime(getTime())
    const onProgress = (): void => {
      const b = v.buffered
      if (b.length) {
        const end = b.end(b.length - 1)
        setBufferedEnd(modeRef.current === 'direct' ? end : startRef.current + end)
      }
    }
    const onPlay = (): void => {
      playIntentRef.current = true
      setPaused(false)
    }
    const onPause = (): void => {
      if (!switchingRef.current) playIntentRef.current = false
      setPaused(true)
    }
    // 탐색 중의 waiting은 잠깐이면 아이콘 없이 지나간다. 오래 걸릴 때만 아이콘을 띄운다
    const onWaiting = (): void => {
      if (!v.seeking && !switchingRef.current) {
        setLoading(true)
        return
      }
      setSeeking(true)
      clearLoadingTimer()
      loadingTimer.current = window.setTimeout(() => {
        loadingTimer.current = null
        setLoading(true)
      }, SEEK_SPINNER_DELAY)
    }
    const onReady = (): void => {
      clearLoadingTimer()
      setLoading(false)
      if (!v.seeking) setSeeking(false)
    }
    const onSeeking = (): void => setSeeking(true)
    const onSeeked = (): void => {
      setSeeking(false)
      // 재생 중이었으면 탐색이 끝나는 즉시 이어서 재생한다
      if (playIntentRef.current && v.paused) void v.play().catch(() => undefined)
    }
    const onEnded = (): void => callbacksRef.current.onEnded()
    const onError = (): void => {
      if (!infoRef.current || !v.getAttribute('src')) return
      if (tryFallback()) return
      setLoading(false)
      setSeeking(false)
      const message = v.error?.message || 'MEDIA_ERR'
      setError(message)
      callbacksRef.current.onError(message)
    }

    v.addEventListener('loadedmetadata', onLoadedMetadata)
    v.addEventListener('timeupdate', onTimeUpdate)
    v.addEventListener('progress', onProgress)
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    v.addEventListener('waiting', onWaiting)
    v.addEventListener('canplay', onReady)
    v.addEventListener('playing', onReady)
    v.addEventListener('seeking', onSeeking)
    v.addEventListener('seeked', onSeeked)
    v.addEventListener('ended', onEnded)
    v.addEventListener('error', onError)
    return () => {
      v.removeEventListener('loadedmetadata', onLoadedMetadata)
      v.removeEventListener('timeupdate', onTimeUpdate)
      v.removeEventListener('progress', onProgress)
      v.removeEventListener('play', onPlay)
      v.removeEventListener('pause', onPause)
      clearLoadingTimer()
      v.removeEventListener('waiting', onWaiting)
      v.removeEventListener('canplay', onReady)
      v.removeEventListener('playing', onReady)
      v.removeEventListener('seeking', onSeeking)
      v.removeEventListener('seeked', onSeeked)
      v.removeEventListener('ended', onEnded)
      v.removeEventListener('error', onError)
    }
  }, [videoRef, open, getTime])

  return {
    info,
    mode,
    audioIndex,
    currentTime,
    duration,
    bufferedEnd,
    paused,
    loading,
    seeking,
    error,
    rate,
    getTime,
    load,
    unload,
    seek,
    togglePlay,
    setRate,
    selectAudio
  }
}

function inBufferedRange(video: HTMLVideoElement, time: number): boolean {
  const buf = video.buffered
  for (let i = 0; i < buf.length; i++) {
    if (time >= buf.start(i) && time <= buf.end(i) - 0.35) return true
  }
  return false
}

export type Player = ReturnType<typeof usePlayer>
