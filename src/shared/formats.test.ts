import { describe, expect, it } from 'vitest'
import { decidePlaybackMode, fallbackMode, parseFrameRate } from './formats'

describe('decidePlaybackMode', () => {
  it('MP4(H.264/AAC)는 바로 재생', () => {
    expect(
      decidePlaybackMode({ container: 'mov,mp4,m4a,3gp,3g2,mj2', videoCodec: 'h264', audioCodec: 'aac' })
    ).toBe('direct')
  })

  it('MKV(H.264/AC3)는 오디오만 변환(remux)', () => {
    expect(
      decidePlaybackMode({ container: 'matroska,webm', videoCodec: 'h264', audioCodec: 'ac3' })
    ).toBe('remux')
  })

  it('AVI(MPEG-4/MP3)는 전체 변환', () => {
    expect(decidePlaybackMode({ container: 'avi', videoCodec: 'mpeg4', audioCodec: 'mp3' })).toBe(
      'transcode'
    )
  })

  it('WAV(PCM)는 바로 재생', () => {
    expect(decidePlaybackMode({ container: 'wav', audioCodec: 'pcm_s16le' })).toBe('direct')
  })

  it('WMA 오디오는 remux로 AAC 변환', () => {
    expect(decidePlaybackMode({ container: 'asf', audioCodec: 'wmav2' })).toBe('remux')
  })
})

describe('fallbackMode', () => {
  it('direct 실패 시 HEVC는 remux, 그 다음 transcode', () => {
    expect(fallbackMode('direct', 'hevc')).toBe('remux')
    expect(fallbackMode('remux', 'hevc')).toBe('transcode')
    expect(fallbackMode('transcode', 'hevc')).toBeNull()
  })
})

describe('parseFrameRate', () => {
  it('parses ffprobe fractions', () => {
    expect(parseFrameRate('30000/1001')).toBeCloseTo(29.97, 2)
    expect(parseFrameRate('25/1')).toBe(25)
    expect(parseFrameRate('60')).toBe(60)
  })

  it('falls back to the next rate when one is unknown', () => {
    expect(parseFrameRate('0/0', '24/1')).toBe(24)
    expect(parseFrameRate(undefined, '90000/1')).toBeUndefined()
    expect(parseFrameRate()).toBeUndefined()
  })
})
