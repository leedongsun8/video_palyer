import { describe, expect, it } from 'vitest'
import { demuxerLavfOptions, mpvArgs, mpvView, mpvVolume } from './mpv'

describe('mpvVolume', () => {
  it('maps silence and full volume to the ends', () => {
    expect(mpvVolume(0)).toBe(0)
    expect(mpvVolume(1)).toBe(100)
  })

  it('undoes the cubic mpv volume curve', () => {
    expect((mpvVolume(0.5) / 100) ** 3).toBeCloseTo(0.5, 2)
  })
})

describe('mpvView', () => {
  const win = { width: 1000, height: 800 }
  const stage = { x: 200, y: 0, width: 600, height: 600 }
  const video = { width: 1600, height: 900 }

  it('boxes the video inside the stage', () => {
    expect(mpvView(win, stage, video, { scale: 1, x: 0, y: 0 })).toEqual({
      left: 0.2,
      top: 0,
      right: 0.2,
      bottom: 0.25,
      zoom: 0,
      panX: 0,
      panY: 0
    })
  })

  it('keeps the stage center fixed when zooming around it', () => {
    const view = mpvView(win, stage, video, { scale: 2, x: -300, y: -300 })
    expect(view.zoom).toBe(1)
    expect(view.panX).toBeCloseTo(0)
    expect(view.panY).toBeCloseTo(0)
  })

  it('converts a top-left anchored zoom into a centered pan', () => {
    const view = mpvView(win, stage, video, { scale: 2, x: 0, y: 0 })
    // 영상 왼쪽 끝이 화면 왼쪽 끝에 붙는다
    const scaled = 1200
    expect((stage.width - scaled) / 2 + view.panX * scaled).toBeCloseTo(0)
    const fitted = 337.5
    const top = (stage.height - fitted * 2) / 2 + view.panY * fitted * 2
    expect(top).toBeCloseTo(((stage.height - fitted) / 2) * 2)
  })
})

describe('demuxerLavfOptions', () => {
  it('asks AVI demuxing to generate missing timestamps', () => {
    expect(demuxerLavfOptions('D:\\\\clips\\\\sample.AVI')).toBe('fflags=+genpts')
    expect(demuxerLavfOptions('/tmp/clip.avi')).toBe('fflags=+genpts')
  })

  it('clears the option for files that are not AVI', () => {
    expect(demuxerLavfOptions('/tmp/clip.mp4')).toBe('')
    expect(demuxerLavfOptions('/tmp/clip.mkv')).toBe('')
  })
})

describe('mpvArgs', () => {
  const base = { ipc: 'pipe', hwdec: true, silent: false, platform: 'win32' }

  it('embeds into the given window', () => {
    const args = mpvArgs({ ...base, wid: '42' })
    expect(args).toContain('--wid=42')
    expect(args).toContain('--hwdec=auto-safe')
    expect(args).not.toContain('--vo=null')
  })

  it('draws nothing without a window', () => {
    const args = mpvArgs({ ...base, wid: null, hwdec: false, platform: 'linux' })
    expect(args).toContain('--vo=null')
    expect(args).toContain('--hwdec=no')
  })
})
