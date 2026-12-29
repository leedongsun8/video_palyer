import { useCallback, useEffect, useRef, useState } from 'react'
import { emptyMpvState, type MpvState } from '@shared/mpv'
import type { MediaInfo } from '@shared/types'
import { clamp } from '../lib/format'

export interface PlayerCallbacks {
  onEnded: () => void
  onError: (message: string) => void
}

/** 탐색이나 파일 전환이 이 시간 안에 끝나면 로딩 아이콘을 띄우지 않는다 */
const SPINNER_DELAY = 1200
/** 명령 뒤 이 시간 동안은 이전 상태 알림을 무시한다 */
const HOLD_MS = 2000

/** main 프로세스가 띄운 mpv 엔진을 조작한다 */
export function usePlayer(callbacks: PlayerCallbacks) {
  const [info, setInfo] = useState<MediaInfo | null>(null)
  const [audioIndex, setAudioIndex] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [paused, setPaused] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rate, setRateState] = useState(1)
  const [videoSize, setVideoSize] = useState({ width: 0, height: 0 })

  const infoRef = useRef<MediaInfo | null>(null)
  const loadIdRef = useRef(0)
  const stateRef = useRef<MpvState>(emptyMpvState())
  const clockRef = useRef({ time: 0, at: 0 })
  const rateRef = useRef(1)
  const pausedRef = useRef(true)
  const durationRef = useRef(0)
  const seekRef = useRef<{ time: number; at: number; seq: number } | null>(null)
  const seekSeqRef = useRef(0)
  const pauseRef = useRef<{ paused: boolean; at: number } | null>(null)
  const endedRef = useRef(false)
  const spinnerTimer = useRef<number | null>(null)
  const callbacksRef = useRef(callbacks)
  callbacksRef.current = callbacks

  const setClock = (time: number): void => {
    clockRef.current = { time, at: performance.now() }
  }

  const getTime = useCallback((): number => {
    if (!infoRef.current) return 0
    if (seekRef.current) return seekRef.current.time
    const { time, at } = clockRef.current
    const s = stateRef.current
    if (pausedRef.current || !s.ready || s.buffering || s.seeking || s.ended) return time
    // mpv는 위치를 띄엄띄엄 알려 주므로 그 사이를 채운다
    const elapsed = Math.min(0.5, (performance.now() - at) / 1000)
    const next = time + elapsed * rateRef.current
    return durationRef.current > 0 ? Math.min(next, durationRef.current) : next
  }, [])

  const clearSpinner = (): void => {
    if (spinnerTimer.current !== null) window.clearTimeout(spinnerTimer.current)
    spinnerTimer.current = null
  }
  const delaySpinner = (): void => {
    if (spinnerTimer.current !== null) return
    spinnerTimer.current = window.setTimeout(() => {
      spinnerTimer.current = null
      setLoading(true)
    }, SPINNER_DELAY)
  }

  const load = useCallback(async (path: string, startAt = 0, autoplay = true): Promise<MediaInfo | null> => {
    const id = ++loadIdRef.current
    const switching = !!infoRef.current
    setError(null)
    if (switching) delaySpinner()
    else setLoading(true)
    try {
      const media = await window.api.probe(path)
      if (id !== loadIdRef.current) return null
      infoRef.current = media
      stateRef.current = { ...emptyMpvState(id), time: startAt, paused: !autoplay }
      seekRef.current = null
      pauseRef.current = null
      endedRef.current = false
      pausedRef.current = !autoplay
      durationRef.current = media.duration
      setClock(startAt)
      setInfo(media)
      setAudioIndex(0)
      setDuration(media.duration)
      setCurrentTime(startAt)
      setPaused(!autoplay)
      setVideoSize({ width: media.width ?? 0, height: media.height ?? 0 })
      window.api.playerCommand({ type: 'load', id, path, start: startAt, autoplay })
      return media
    } catch (e) {
      if (id !== loadIdRef.current) return null
      clearSpinner()
      setLoading(false)
      const message = e instanceof Error ? e.message : String(e)
      setError(message)
      callbacksRef.current.onError(message)
      return null
    }
  }, [])

  const unload = useCallback(() => {
    const id = ++loadIdRef.current
    infoRef.current = null
    stateRef.current = emptyMpvState(id)
    seekRef.current = null
    pauseRef.current = null
    pausedRef.current = true
    durationRef.current = 0
    clearSpinner()
    setInfo(null)
    setCurrentTime(0)
    setDuration(0)
    setPaused(true)
    setLoading(false)
    setError(null)
    setVideoSize({ width: 0, height: 0 })
    window.api.playerCommand({ type: 'stop', id })
  }, [])

  const seek = useCallback((time: number) => {
    if (!infoRef.current) return
    const t = clamp(time, 0, Math.max(0, durationRef.current - 0.5))
    const seq = ++seekSeqRef.current
    seekRef.current = { time: t, at: performance.now(), seq }
    setClock(t)
    setCurrentTime(t)
    window.api.playerCommand({ type: 'seek', time: t, seq })
  }, [])

  const setPausedTo = useCallback(
    (next: boolean) => {
      if (!infoRef.current) return
      setClock(getTime())
      pausedRef.current = next
      pauseRef.current = { paused: next, at: performance.now() }
      setPaused(next)
      window.api.playerCommand({ type: 'pause', paused: next })
    },
    [getTime]
  )

  const togglePlay = useCallback(() => setPausedTo(!pausedRef.current), [setPausedTo])
  const isPaused = useCallback(() => pausedRef.current, [])

  const setRate = useCallback(
    (r: number) => {
      const next = Math.round(clamp(r, 0.25, 4) * 100) / 100
      setClock(getTime())
      rateRef.current = next
      setRateState(next)
      window.api.playerCommand({ type: 'speed', rate: next })
    },
    [getTime]
  )

  const selectAudio = useCallback((index: number) => {
    if (!infoRef.current) return
    setAudioIndex(index)
    window.api.playerCommand({ type: 'audio', index })
  }, [])

  useEffect(() => {
    const off = window.api.onPlayerState((s) => {
      if (s.id !== loadIdRef.current || !infoRef.current) return
      const prev = stateRef.current
      stateRef.current = s
      const now = performance.now()

      if (s.error) {
        if (prev.error) return
        clearSpinner()
        setLoading(false)
        pausedRef.current = true
        setPaused(true)
        setError(s.error)
        callbacksRef.current.onError(s.error)
        return
      }

      if (s.duration > 0 && s.duration !== durationRef.current) {
        durationRef.current = s.duration
        setDuration(s.duration)
      }
      if (s.width > 0 && s.height > 0) {
        setVideoSize((v) => (v.width === s.width && v.height === s.height ? v : { width: s.width, height: s.height }))
      }

      const wantPause = pauseRef.current
      if (wantPause && (wantPause.paused === s.paused || now - wantPause.at > HOLD_MS)) pauseRef.current = null
      if (!pauseRef.current && s.paused !== pausedRef.current) {
        pausedRef.current = s.paused
        setPaused(s.paused)
      }

      const target = seekRef.current
      if (target) {
        if (s.seekDone >= target.seq || now - target.at > HOLD_MS) seekRef.current = null
      }
      if (!seekRef.current) {
        setClock(s.time)
        setCurrentTime(s.time)
      }

      if (s.ready && !s.buffering && !s.seeking) {
        clearSpinner()
        setLoading(false)
      } else if (s.buffering) {
        setLoading(true)
      } else if (s.seeking) {
        delaySpinner()
      }

      if (s.ended && !endedRef.current && !seekRef.current) {
        endedRef.current = true
        callbacksRef.current.onEnded()
      } else if (!s.ended) {
        endedRef.current = false
      }
    })
    return () => {
      off()
      clearSpinner()
    }
  }, [])

  return {
    info,
    audioIndex,
    currentTime,
    duration,
    paused,
    loading,
    error,
    rate,
    videoSize,
    getTime,
    load,
    unload,
    seek,
    togglePlay,
    setPausedTo,
    isPaused,
    setRate,
    selectAudio
  }
}

export type Player = ReturnType<typeof usePlayer>
