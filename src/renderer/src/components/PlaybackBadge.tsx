import { useEffect, useState } from 'react'
import type { PlaybackMode, PlaybackStats, VideoEncoder } from '@shared/types'
import { useT } from '../lib/i18n'

const ENCODER_NAME: Record<VideoEncoder, string> = {
  libx264: 'CPU(x264)',
  h264_nvenc: 'GPU(NVENC)',
  h264_qsv: 'GPU(Intel QSV)',
  h264_amf: 'GPU(AMD AMF)'
}
const POLL_MS = 2000
const BUSY_CPU = 85

interface Props {
  mode: PlaybackMode
  /** 열려 있는 영상이 있을 때만 보인다 */
  active: boolean
}

/** 현재 재생 방식(직접/리먹스/변환)과, 변환 중이면 쓰는 인코더와 CPU 사용률을 보여 준다 */
export function PlaybackBadge({ mode, active }: Props) {
  const t = useT()
  const [stats, setStats] = useState<PlaybackStats | null>(null)

  useEffect(() => {
    if (!active || mode === 'direct') {
      setStats(null)
      return
    }
    let alive = true
    const poll = (): void => {
      void window.api.getPlaybackStats().then((s) => alive && setStats(s))
    }
    poll()
    const id = window.setInterval(poll, POLL_MS)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [active, mode])

  if (!active) return null

  const label =
    mode === 'direct'
      ? t('modeDirect')
      : mode === 'remux'
        ? t('modeRemux')
        : `${t('modeTranscode')} · ${stats ? ENCODER_NAME[stats.encoder] : '…'}`
  const busy = mode !== 'direct' && !!stats && stats.cpu >= BUSY_CPU

  return (
    <div className={`playback-badge mode-${mode}${busy ? ' busy' : ''}`} title={t('modeBadgeHint')}>
      {label}
      {mode !== 'direct' && stats && <span className="playback-cpu">{`CPU ${stats.cpu}%`}</span>}
    </div>
  )
}
