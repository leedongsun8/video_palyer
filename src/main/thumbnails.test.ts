import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import ffmpegStatic from 'ffmpeg-static'
import { getThumbnail, previousKeyframe, releaseThumbnail, resetThumbnailsForTests } from './thumbnails'

const dir = mkdtempSync(join(tmpdir(), 'sage-thumb-'))
const ffmpeg = ffmpegStatic as unknown as string

function makeVideo(name: string, args: string[]): string {
  const path = join(dir, name)
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...args, path], { stdio: 'pipe' })
  return path
}

afterAll(() => rmSync(dir, { recursive: true, force: true }))

beforeEach(() => resetThumbnailsForTests())

describe('previousKeyframe', () => {
  it('목표보다 앞선 마지막 키프레임을 고른다', () => {
    expect(previousKeyframe([1.466667, 3.466667, 5.466667, 7.466667], 8.966667)).toBe(7.466667)
    expect(previousKeyframe([1.466667, 3.466667], 1.466667)).toBe(1.466667)
    expect(previousKeyframe([], 3)).toBeNull()
  })
})

describe('getThumbnail accurate', () => {
  it('긴 영상의 뒤쪽 책갈피 그림이 제한 시간 안에 나온다', async () => {
    const path = makeVideo('long-1080.mp4', [
      '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30',
      '-t', '210', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '60'
    ])
    const started = Date.now()
    const bytes = await getThumbnail(path, 200, true, 'late')
    const elapsed = Date.now() - started
    expect(bytes && bytes.length > 100).toBe(true)
    expect(elapsed).toBeLessThan(5000)
  }, 120000)

  it('MP4는 요청한 시각의 장면과 같다', async () => {
    const path = makeVideo('clip.mp4', [
      '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30',
      '-t', '12', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '30'
    ])
    const accurate = await getThumbnail(path, 7.5, true, 'mp4')
    const reference = execFileSync(ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-nostdin',
      '-i', path, '-ss', '7.500',
      '-map', '0:V:0', '-frames:v', '1', '-vf', 'scale=320:-2',
      '-c:v', 'mjpeg', '-q:v', '5', '-f', 'image2pipe', 'pipe:1'
    ])
    expect(accurate).toBeTruthy()
    expect(Buffer.from(accurate!)).toEqual(reference)
  }, 30000)

  it('TS는 요청한 시각의 장면과 맞춘다', async () => {
    const src = makeVideo('clip-src.mp4', [
      '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30',
      '-t', '12', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '60'
    ])
    const path = join(dir, 'clip.ts')
    execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', src, '-c', 'copy', '-f', 'mpegts', path], { stdio: 'pipe' })
    const probe = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-ss', '7.5', '-i', path, '-frames:v', '1', '-f', 'null', '-'], {
      encoding: 'utf8'
    })
    if (probe.status !== 0) {
      // 이 환경의 ffmpeg-static이 MPEG-TS를 열다 죽으면 장면 대조는 건너뛴다
      return
    }
    const accurate = await getThumbnail(path, 7.5, true, 'ts')
    const reference = execFileSync(ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-nostdin',
      '-i', path, '-ss', '7.500',
      '-map', '0:V:0', '-frames:v', '1', '-vf', 'scale=320:-2',
      '-c:v', 'mjpeg', '-q:v', '5', '-f', 'image2pipe', 'pipe:1'
    ])
    expect(accurate).toBeTruthy()
    expect(Buffer.from(accurate!)).toEqual(reference)
  }, 30000)
})

describe('releaseThumbnail', () => {
  it('같은 그림을 기다리는 카드가 있으면 요청을 유지한다', async () => {
    const path = makeVideo('share.mp4', [
      '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30',
      '-t', '8', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'
    ])
    const a = getThumbnail(path, 3, true, 'card-a')
    const b = getThumbnail(path, 3, true, 'card-b')
    releaseThumbnail(path, 3, true, 'card-a')
    const [left, kept] = await Promise.all([a, b])
    expect(kept && kept.length > 100).toBe(true)
    expect(left).toEqual(kept)
  }, 30000)
})
