import { basename } from 'node:path'
import { parseFrameRate } from '@shared/formats'
import type { MediaInfo } from '@shared/types'
import { runFfprobe } from './ffmpeg'

const TEXT_SUBTITLE_CODECS = ['subrip', 'srt', 'ass', 'ssa', 'webvtt', 'mov_text', 'text']

interface ProbeStream {
  codec_type: string
  codec_name?: string
  width?: number
  height?: number
  channels?: number
  avg_frame_rate?: string
  r_frame_rate?: string
  disposition?: { attached_pic?: number }
  tags?: { language?: string; title?: string }
}

export async function probeMedia(path: string): Promise<MediaInfo> {
  const json = await runFfprobe([
    '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path
  ])
  const data = JSON.parse(json) as {
    format?: { format_name?: string; duration?: string }
    streams?: ProbeStream[]
  }
  const streams = data.streams ?? []
  // 앨범아트(attached_pic)는 영상으로 취급하지 않는다
  const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic)
  const audios = streams.filter((s) => s.codec_type === 'audio')
  const subs = streams.filter((s) => s.codec_type === 'subtitle')
  const container = data.format?.format_name ?? ''

  return {
    path,
    name: basename(path),
    duration: Number(data.format?.duration) || 0,
    container,
    videoCodec: video?.codec_name,
    width: video?.width,
    height: video?.height,
    fps: parseFrameRate(video?.avg_frame_rate, video?.r_frame_rate),
    audioTracks: audios.map((s, index) => ({
      index,
      codec: s.codec_name ?? 'unknown',
      language: s.tags?.language,
      title: s.tags?.title,
      channels: s.channels
    })),
    subtitleTracks: subs.map((s, index) => ({
      index,
      codec: s.codec_name ?? 'unknown',
      language: s.tags?.language,
      title: s.tags?.title,
      extractable: TEXT_SUBTITLE_CODECS.includes(s.codec_name ?? '')
    }))
  }
}

const infoCache = new Map<string, MediaInfo>()

export async function getMediaInfo(path: string): Promise<MediaInfo> {
  const cached = infoCache.get(path)
  if (cached) return cached
  const info = await probeMedia(path)
  if (infoCache.size > 50) infoCache.clear()
  infoCache.set(path, info)
  return info
}
