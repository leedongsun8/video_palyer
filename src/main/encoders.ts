import { hardwareEncoderCandidates, videoEncodeArgs } from '@shared/encoders'
import type { VideoEncoder } from '@shared/types'
import { runFfmpegBinary } from './ffmpeg'

const FORCEABLE: VideoEncoder[] = ['libx264', 'h264_nvenc', 'h264_qsv', 'h264_amf']
let current: VideoEncoder = 'libx264'
let detection: Promise<VideoEncoder> | null = null

async function works(encoder: VideoEncoder): Promise<boolean> {
  try {
    await runFfmpegBinary(
      [
        '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-f', 'lavfi', '-i', 'color=c=black:s=320x240:r=30:d=0.5',
        '-frames:v', '5', ...videoEncodeArgs(encoder), '-f', 'null', '-'
      ],
      10000
    )
    return true
  } catch {
    return false
  }
}

/** 이 PC에서 실제로 동작하는 그래픽카드 인코더를 한 번만 찾는다. 없으면 CPU(libx264) */
export function detectEncoder(): Promise<VideoEncoder> {
  detection ??= (async () => {
    // 시험/문제 확인용: VP_FORCE_ENCODER=h264_nvenc 처럼 검사 없이 인코더를 고정한다
    const forced = process.env.VP_FORCE_ENCODER as VideoEncoder | undefined
    if (forced && FORCEABLE.includes(forced)) {
      current = forced
      return current
    }
    for (const encoder of hardwareEncoderCandidates(process.platform)) {
      if (await works(encoder)) {
        current = encoder
        return current
      }
    }
    return current
  })()
  return detection
}

let gpuEnabled = true

export function setGpuEnabled(enabled: boolean): void {
  gpuEnabled = enabled
}

/** 지금 변환에 실제로 쓸 인코더 (설정에서 그래픽카드를 끄면 항상 CPU) */
export function currentEncoder(): VideoEncoder {
  return gpuEnabled ? current : 'libx264'
}

/** 그래픽카드 변환이 실제 재생 중 실패했을 때 CPU로 되돌린다 */
export function fallBackToCpuEncoder(): void {
  current = 'libx264'
}
