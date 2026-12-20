import { useEffect, useState, type RefObject } from 'react'
import { extOf } from '@shared/formats'
import type { MediaInfo, PlaybackMode, PlaybackStats, VideoEncoder } from '@shared/types'
import { useTimedShow } from '../hooks/useTimedShow'
import { useT } from '../lib/i18n'

const ENCODER_NAME: Record<VideoEncoder, string> = {
  libx264: 'CPU(x264)',
  h264_nvenc: 'GPU(NVENC)',
  h264_qsv: 'GPU(Intel QSV)',
  h264_amf: 'GPU(AMD AMF)'
}
const SHOW_MS = 5000
const BUSY_CPU = 85

interface Props {
  mediaKey: string | null
  peek?: number
  info: MediaInfo
  mode: PlaybackMode
  audioIndex: number
  loading: boolean
  gpuTranscode: boolean
  version: string
  videoRef: RefObject<HTMLVideoElement | null>
}

interface VideoState {
  width: number
  height: number
  /** 버퍼링으로 재생이 멈춘 적이 있는지 볼 수 있는 디코딩된 프레임 수 / 버린 프레임 수 */
  decoded: number
  dropped: number
}

/** 영상을 열거나 화면을 클릭할 때(태그와 같은 5초) 오른쪽 위에 재생 정보를 보여 준다. 문제 화면을 캡처해 원인을 찾기 위한 것 */
export function PlaybackInfo({ mediaKey, peek = 0, info, mode, audioIndex, loading, gpuTranscode, version, videoRef }: Props) {
  const t = useT()
  const visible = useTimedShow(mediaKey, peek, SHOW_MS)
  const [stats, setStats] = useState<PlaybackStats | null>(null)
  const [video, setVideo] = useState<VideoState | null>(null)

  useEffect(() => {
    if (!visible) return
    let alive = true
    const poll = (): void => {
      void window.api.getPlaybackStats().then((s) => alive && setStats(s))
      const v = videoRef.current
      if (v) {
        const q = v.getVideoPlaybackQuality?.()
        setVideo({
          width: v.videoWidth,
          height: v.videoHeight,
          decoded: q?.totalVideoFrames ?? 0,
          dropped: q?.droppedVideoFrames ?? 0
        })
      }
    }
    poll()
    const id = window.setInterval(poll, 1000)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [visible, videoRef])

  if (!visible) return null

  const modeLabel = mode === 'direct' ? t('modeDirect') : mode === 'remux' ? t('modeRemux') : t('modeTranscode')
  const audio = info.audioTracks[audioIndex]
  const resolution = info.width && info.height ? `${info.width}×${info.height}` : video?.width ? `${video.width}×${video.height}` : null
  const videoLine = [info.videoCodec ?? t('infoNone'), resolution, info.fps ? `${Math.round(info.fps * 100) / 100}fps` : null]
    .filter(Boolean)
    .join(' · ')
  const busy = !!stats && stats.cpu >= BUSY_CPU

  return (
    <div className={`playback-info${busy ? ' busy' : ''}`}>
      <div className="playback-info-title">{modeLabel}</div>
      <dl>
        <dt>{t('infoFile')}</dt>
        <dd>{extOf(info.path)}</dd>
        <dt>{t('infoVideo')}</dt>
        <dd>{videoLine}</dd>
        <dt>{t('infoAudio')}</dt>
        <dd>{audio ? [audio.codec, audio.channels ? `${audio.channels}ch` : null].filter(Boolean).join(' · ') : t('infoNone')}</dd>
        {mode === 'transcode' && (
          <>
            <dt>{t('infoEncoder')}</dt>
            <dd>{stats ? ENCODER_NAME[stats.encoder] : '…'}</dd>
            <dt>{t('infoGpuSetting')}</dt>
            <dd>{gpuTranscode ? t('on') : t('off')}</dd>
          </>
        )}
        <dt>CPU</dt>
        <dd>{stats ? `${stats.cpu}%` : '…'}</dd>
        <dt>{t('infoFrames')}</dt>
        <dd>{video ? `${video.decoded} / ${t('infoDropped')} ${video.dropped}` : '…'}</dd>
        <dt>{t('infoState')}</dt>
        <dd>{loading ? t('infoBuffering') : t('infoPlayingOk')}</dd>
        <dt>{t('infoApp')}</dt>
        <dd>{version}</dd>
      </dl>
    </div>
  )
}
