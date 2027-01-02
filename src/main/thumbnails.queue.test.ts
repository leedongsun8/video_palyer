import { beforeEach, describe, expect, it, vi } from 'vitest'

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 1, 2, 3, 4])
const fallback = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 9, 9, 9, 9])

let captureImpl: (args: string[], timeout?: number, low?: boolean, signal?: AbortSignal) => Promise<{ stdout: Buffer; stderr: string }>
let binaryImpl: (args: string[], timeout?: number, low?: boolean, signal?: AbortSignal) => Promise<Buffer>

vi.mock('./ffmpeg', () => ({
  runFfmpegCapture: (args: string[], timeout?: number, low?: boolean, signal?: AbortSignal) =>
    captureImpl(args, timeout, low, signal),
  runFfmpegBinary: (args: string[], timeout?: number, low?: boolean, signal?: AbortSignal) =>
    binaryImpl(args, timeout, low, signal),
  runFfprobe: async () => '{}'
}))

import { getThumbnail, releaseThumbnail, resetThumbnailsForTests } from './thumbnails'

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new Error('aborted'))
    })
  })
}

beforeEach(() => {
  resetThumbnailsForTests()
  captureImpl = async () => ({ stdout: jpeg, stderr: '' })
  binaryImpl = async () => fallback
})

describe('accurate thumbnail queue', () => {
  it('화면에서 빠진 요청은 건너뛰고 남은 요청을 처리한다', async () => {
    const seen: string[] = []
    captureImpl = async (args, _t, _l, signal) => {
      const ss = args[args.indexOf('-ss') + 1]
      seen.push(ss)
      await delay(80, signal)
      return { stdout: Buffer.concat([jpeg, Buffer.from(ss)]), stderr: '' }
    }

    const first = getThumbnail('/v/a.mp4', 10, true, 'old')
    const second = getThumbnail('/v/a.mp4', 20, true, 'keep')
    releaseThumbnail('/v/a.mp4', 10, true, 'old')
    const [gone, kept] = await Promise.all([first, second])
    expect(gone).toBeNull()
    expect(kept && kept.length > 0).toBe(true)
    expect(seen).toContain('20.000')
  })

  it('놓친 요청 뒤에 같은 그림을 다시 받으면 그림이 나온다', async () => {
    captureImpl = async (_args, _t, _l, signal) => {
      await delay(80, signal)
      return { stdout: jpeg, stderr: '' }
    }
    const first = getThumbnail('/v/a.mp4', 60, true, 'x')
    await delay(15)
    releaseThumbnail('/v/a.mp4', 60, true, 'x')
    const second = await getThumbnail('/v/a.mp4', 60, true, 'y')
    expect(second).toEqual(new Uint8Array(jpeg))
    expect(await first).toBeNull()
  })

  it('정확한 그림이 실패하면 키프레임 그림을 대신 돌려준다', async () => {
    captureImpl = async () => {
      throw new Error('accurate failed')
    }
    binaryImpl = async (args) => {
      expect(args).toContain('-skip_frame')
      return fallback
    }
    const bytes = await getThumbnail('/v/a.mp4', 12, true, 'fallback')
    expect(bytes).toEqual(new Uint8Array(fallback))
  })
})
