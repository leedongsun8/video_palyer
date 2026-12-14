import type { VideoEncoder } from './types'

/** 실시간 변환 재생에서 만들 영상의 최대 세로 해상도 */
export const MAX_TRANSCODE_HEIGHT = 1080

export function isHardwareEncoder(encoder: VideoEncoder): boolean {
  return encoder !== 'libx264'
}

/** 써 볼 그래픽카드 인코더. 앞에서부터 시험해서 처음 되는 것을 쓴다 */
export function hardwareEncoderCandidates(platform: string): VideoEncoder[] {
  return platform === 'win32' ? ['h264_nvenc', 'h264_qsv', 'h264_amf'] : ['h264_nvenc']
}

/** 인코더별 영상 변환 옵션. 속도 우선(실시간 재생용), 키프레임을 자주 둬서 시작/탐색이 빠르게 한다 */
export function videoEncodeArgs(encoder: VideoEncoder, maxHeight = MAX_TRANSCODE_HEIGHT): string[] {
  const scale = ['-vf', `scale=-2:'min(${maxHeight},ih)'`]
  switch (encoder) {
    case 'h264_nvenc':
      return [
        '-c:v', 'h264_nvenc', '-preset', 'p3', '-tune', 'll', '-rc', 'vbr', '-cq', '23', '-b:v', '0',
        '-bf', '0', '-g', '48', '-pix_fmt', 'yuv420p', ...scale
      ]
    case 'h264_qsv':
      return [
        '-c:v', 'h264_qsv', '-preset', 'veryfast', '-global_quality', '23',
        '-g', '48', '-pix_fmt', 'nv12', ...scale
      ]
    case 'h264_amf':
      return [
        '-c:v', 'h264_amf', '-quality', 'speed', '-rc', 'cqp', '-qp_i', '22', '-qp_p', '24',
        '-g', '48', '-pix_fmt', 'yuv420p', ...scale
      ]
    default:
      return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', ...scale]
  }
}
