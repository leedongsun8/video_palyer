import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import ffmpegStatic from 'ffmpeg-static'
import ffprobeStatic from 'ffprobe-static'

/** 패키징 후에는 바이너리가 app.asar.unpacked 안에 있다 */
function unpacked(p: string): string {
  return p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')
}

export const FFMPEG_PATH = unpacked(ffmpegStatic as unknown as string)
export const FFPROBE_PATH = unpacked(ffprobeStatic.path)

export function runFfprobe(args: string[]): Promise<string> {
  return collect(FFPROBE_PATH, args)
}

export function runFfmpeg(args: string[]): Promise<string> {
  return collect(FFMPEG_PATH, args)
}

export function spawnFfmpeg(args: string[]): ChildProcessWithoutNullStreams {
  return spawn(FFMPEG_PATH, args, { windowsHide: true })
}

function collect(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { windowsHide: true })
    const out: Buffer[] = []
    const err: Buffer[] = []
    proc.stdout.on('data', (d: Buffer) => out.push(d))
    proc.stderr.on('data', (d: Buffer) => err.push(d))
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out).toString('utf8'))
      else reject(new Error(Buffer.concat(err).toString('utf8').slice(-2000) || `exit ${code}`))
    })
  })
}
