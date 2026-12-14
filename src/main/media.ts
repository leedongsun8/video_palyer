import { createReadStream, promises as fs } from 'node:fs'
import { basename } from 'node:path'
import { Readable } from 'node:stream'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { protocol } from 'electron'
import { MEDIA_SCHEME } from '@shared/ipc'
import { decidePlaybackMode, parseFrameRate } from '@shared/formats'
import type { MediaInfo, PlaybackMode } from '@shared/types'
import { isHardwareEncoder, videoEncodeArgs } from '@shared/encoders'
import type { PlaybackStats, VideoEncoder } from '@shared/types'
import { currentEncoder, detectEncoder, fallBackToCpuEncoder } from './encoders'
import { sampleCpuLoad } from './cpuLoad'
import { PRIORITY, runFfprobe, setProcessPriority, spawnFfmpeg } from './ffmpeg'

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
    })),
    mode: decidePlaybackMode({
      container,
      videoCodec: video?.codec_name,
      audioCodec: audios[0]?.codec_name
    })
  }
}

export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_SCHEME,
      privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true }
    }
  ])
}

/** 한 번에 하나의 변환 스트림만 유지한다 (탐색하면 이전 ffmpeg는 종료) */
let activeProc: ChildProcessWithoutNullStreams | null = null

/** 재생 중 열려 있는 파일 읽기 스트림. 삭제하기 전에 닫아야 Windows가 파일을 놓아준다 */
const openReads = new Set<{ path: string; stream: ReturnType<typeof createReadStream> }>()

function trackRead(path: string, stream: ReturnType<typeof createReadStream>): ReturnType<typeof createReadStream> {
  const entry = { path, stream }
  openReads.add(entry)
  stream.once('close', () => openReads.delete(entry))
  return stream
}

/** 이 파일을 쓰고 있는 재생 스트림(직접 읽기, FFmpeg 변환)을 모두 닫는다 */
export function releaseFile(path: string): void {
  killActiveStream()
  for (const entry of [...openReads]) {
    if (entry.path === path) {
      entry.stream.destroy()
      openReads.delete(entry)
    }
  }
}

export function killActiveStream(): void {
  if (activeProc && activeProc.exitCode === null) activeProc.kill('SIGKILL')
  activeProc = null
}

export function getPlaybackStats(): PlaybackStats {
  return { encoder: currentEncoder(), cpu: sampleCpuLoad() }
}

export function handleMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    const url = new URL(request.url)
    const path = url.searchParams.get('path')
    if (!path) return new Response('missing path', { status: 400 })
    try {
      if (url.host === 'direct') return await serveFile(path, request.headers.get('range'))
      if (url.host === 'stream') {
        const mode = (url.searchParams.get('mode') ?? 'transcode') as PlaybackMode
        const start = Number(url.searchParams.get('start')) || 0
        const audio = Number(url.searchParams.get('audio')) || 0
        return serveStream(path, mode, start, audio)
      }
      return new Response('not found', { status: 404 })
    } catch (e) {
      return new Response(String(e), { status: 500 })
    }
  })
}

const MIME: Record<string, string> = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm',
  mkv: 'video/webm', ogv: 'video/ogg', ogg: 'audio/ogg', opus: 'audio/ogg',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', wav: 'audio/wav'
}

async function serveFile(path: string, range: string | null): Promise<Response> {
  const { size } = await fs.stat(path)
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  const headers: Record<string, string> = {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes'
  }
  const m = range ? /bytes=(\d*)-(\d*)/.exec(range) : null
  if (!m || (m[1] === '' && m[2] === '')) {
    headers['Content-Length'] = String(size)
    return new Response(toWeb(trackRead(path, createReadStream(path))), { status: 200, headers })
  }
  let start: number
  let end: number
  if (m[1] === '') {
    start = Math.max(0, size - Number(m[2]))
    end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  }
  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
  }
  headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  headers['Content-Length'] = String(end - start + 1)
  return new Response(toWeb(trackRead(path, createReadStream(path, { start, end }))), {
    status: 206,
    headers
  })
}

export function buildStreamArgs(
  path: string,
  mode: PlaybackMode,
  start: number,
  audio: number,
  videoCodec?: string,
  encoder: VideoEncoder = 'libx264'
): string[] {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin']
  // 그래픽카드로 디코딩도 맡긴다(실패하면 ffmpeg가 CPU 디코딩으로 넘어감)
  if (mode === 'transcode' && isHardwareEncoder(encoder)) args.push('-hwaccel', 'auto')
  if (start > 0) args.push('-ss', start.toFixed(3))
  args.push('-i', path, '-map', '0:V:0?', '-map', `0:a:${audio}?`, '-sn', '-dn')
  if (mode === 'remux') {
    args.push('-c:v', 'copy')
    // Chromium은 MP4 안의 HEVC를 hvc1 태그로만 인식한다
    if (videoCodec === 'hevc') args.push('-tag:v', 'hvc1')
  } else {
    // 실시간 변환이 가능하도록 1080p로 제한하고, 그래픽카드가 있으면 그것으로 인코딩한다
    args.push(...videoEncodeArgs(encoder))
  }
  args.push(
    '-c:a', 'aac', '-b:a', '192k', '-ac', '2',
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
    '-f', 'mp4', 'pipe:1'
  )
  return args
}

async function serveStream(
  path: string,
  mode: PlaybackMode,
  start: number,
  audio: number
): Promise<Response> {
  killActiveStream()
  const info = await getMediaInfo(path)
  if (mode === 'transcode') await detectEncoder()

  const launch = (encoder: VideoEncoder): ChildProcessWithoutNullStreams => {
    const next = spawnFfmpeg(buildStreamArgs(path, mode, start, audio, info.videoCodec, encoder))
    activeProc = next
    if (mode === 'transcode') setProcessPriority(next.pid, PRIORITY.playback)
    next.stderr.on('data', (d: Buffer) => console.error('[ffmpeg]', d.toString().trim()))
    next.stdout.on('error', () => undefined)
    return next
  }

  let proc = launch(mode === 'transcode' ? currentEncoder() : 'libx264')
  let cancelled = false

  // remux는 실시간보다 훨씬 빠르므로, 소비 속도에 맞춰 stdout을 멈췄다 재개한다
  const body = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        const attach = (p: ChildProcessWithoutNullStreams): void => {
          let gotData = false
          p.stdout.on('data', (chunk: Buffer) => {
            gotData = true
            try {
              controller.enqueue(new Uint8Array(chunk))
              if ((controller.desiredSize ?? 1) <= 0) p.stdout.pause()
            } catch {
              p.kill('SIGKILL')
            }
          })
          p.on('close', (code) => {
            // 그래픽카드 인코딩이 시작도 못 하고 실패하면 CPU 인코딩으로 다시 시도한다
            const failedToStart = !gotData && code !== 0 && activeProc === p && !cancelled
            if (failedToStart && mode === 'transcode' && currentEncoder() !== 'libx264') {
              fallBackToCpuEncoder()
              proc = launch('libx264')
              attach(proc)
              return
            }
            try {
              controller.close()
            } catch {
              /* 이미 취소됨 */
            }
          })
        }
        attach(proc)
      },
      pull() {
        proc.stdout.resume()
      },
      cancel() {
        cancelled = true
        proc.kill('SIGKILL')
      }
    },
    new ByteLengthQueuingStrategy({ highWaterMark: 8 * 1024 * 1024 })
  )
  return new Response(body, { status: 200, headers: { 'Content-Type': 'video/mp4' } })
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

function toWeb(stream: Readable): ReadableStream<Uint8Array> {
  return Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>
}
