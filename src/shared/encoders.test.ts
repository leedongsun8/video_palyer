import { describe, expect, it } from 'vitest'
import { hardwareEncoderCandidates, isHardwareEncoder, videoEncodeArgs } from './encoders'

describe('encoders', () => {
  it('CPU 인코더는 x264, 나머지는 그래픽카드', () => {
    expect(isHardwareEncoder('libx264')).toBe(false)
    expect(isHardwareEncoder('h264_nvenc')).toBe(true)
  })

  it('Windows는 NVIDIA → Intel → AMD 순으로 시험', () => {
    expect(hardwareEncoderCandidates('win32')).toEqual(['h264_nvenc', 'h264_qsv', 'h264_amf'])
    expect(hardwareEncoderCandidates('linux')).toEqual(['h264_nvenc'])
  })

  it('인코더 이름과 1080p 제한이 옵션에 들어간다', () => {
    for (const enc of ['libx264', 'h264_nvenc', 'h264_qsv', 'h264_amf'] as const) {
      const args = videoEncodeArgs(enc)
      expect(args[args.indexOf('-c:v') + 1]).toBe(enc)
      expect(args.join(' ')).toContain('min(1080,ih)')
    }
    expect(videoEncodeArgs('libx264', 720).join(' ')).toContain('min(720,ih)')
  })
})
