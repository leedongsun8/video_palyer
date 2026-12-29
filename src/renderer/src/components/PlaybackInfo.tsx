import { useEffect, useState } from 'react'
import { extOf } from '@shared/formats'
import type { MediaInfo, PlaybackStats } from '@shared/types'
import { useTimedShow } from '../hooks/useTimedShow'
import { useT } from '../lib/i18n'

const SHOW_MS = 5000
const BUSY_CPU = 85

interface Props {
  mediaKey: string | null
  peek?: number
  info: MediaInfo
  audioIndex: number
  loading: boolean
  version: string
}

/** 영상을 열거나 화면을 클릭할 때(태그와 같은 5초) 오른쪽 위에 재생 정보를 보여 준다. 문제 화면을 캡처해 원인을 찾기 위한 것 */
export function PlaybackInfo({ mediaKey, peek = 0, info, audioIndex, loading, version }: Props) {
  const t = useT()
  const visible = useTimedShow(mediaKey, peek, SHOW_MS)
  const [stats, setStats] = useState<PlaybackStats | null>(null)

  useEffect(() => {
    if (!visible) return
    let alive = true
    const poll = (): void => {
      void window.api.getPlaybackStats().then((s) => alive && setStats(s))
    }
    poll()
    const id = window.setInterval(poll, 1000)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [visible])

  if (!visible) return null

  const audio = info.audioTracks[audioIndex]
  const resolution = info.width && info.height ? `${info.width}×${info.height}` : null
  const videoLine = [info.videoCodec ?? t('infoNone'), resolution, info.fps ? `${Math.round(info.fps * 100) / 100}fps` : null]
    .filter(Boolean)
    .join(' · ')
  const busy = !!stats && stats.cpu >= BUSY_CPU
  const decoder = !stats ? '…' : stats.decoder && stats.decoder !== 'no' ? `GPU(${stats.decoder})` : 'CPU'

  return (
    <div className={`playback-info${busy ? ' busy' : ''}`}>
      <div className="playback-info-title">{t('infoEngine')}</div>
      <dl>
        <dt>{t('infoFile')}</dt>
        <dd>{extOf(info.path)}</dd>
        <dt>{t('infoVideo')}</dt>
        <dd>{videoLine}</dd>
        <dt>{t('infoAudio')}</dt>
        <dd>{audio ? [audio.codec, audio.channels ? `${audio.channels}ch` : null].filter(Boolean).join(' · ') : t('infoNone')}</dd>
        {info.videoCodec && (
          <>
            <dt>{t('infoDecoder')}</dt>
            <dd>{decoder}</dd>
          </>
        )}
        <dt>CPU</dt>
        <dd>{stats ? `${stats.cpu}%` : '…'}</dd>
        {info.videoCodec && (
          <>
            <dt>{t('infoFrames')}</dt>
            <dd>{stats ? `${Math.round(stats.fps)}fps / ${t('infoDropped')} ${stats.dropped}` : '…'}</dd>
          </>
        )}
        <dt>{t('infoState')}</dt>
        <dd>{loading ? t('infoBuffering') : t('infoPlayingOk')}</dd>
        <dt>{t('infoApp')}</dt>
        <dd>{version}</dd>
      </dl>
    </div>
  )
}
