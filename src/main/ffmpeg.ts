import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { constants, setPriority } from 'node:os'
import ffmpegStatic from 'ffmpeg-static'
import ffprobeStatic from 'ffprobe-static'

/** 패키징 후에는 바이너리가 app.asar.unpacked 안에 있다 */
function unpacked(p: string): string {
  return p.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')
}

export const FFMPEG_PATH = unpacked(ffmpegStatic as unknown as string)
export const FFPROBE_PATH = unpacked(ffprobeStatic.path)

export async function runFfprobe(args: string[]): Promise<string> {
  return (await collect(FFPROBE_PATH, args)).toString('utf8')
}

export async function runFfmpeg(args: string[]): Promise<string> {
  return (await collect(FFMPEG_PATH, args)).toString('utf8')
}

/** lowPriority: 재생 중인 변환을 방해하지 않도록 백그라운드 우선순위로 실행 */
export function runFfmpegBinary(args: string[], timeoutMs?: number, lowPriority = false): Promise<Buffer> {
  return collect(FFMPEG_PATH, args, timeoutMs, lowPriority)
}

/** 프로세스 우선순위 변경. 권한이 없는 등 실패해도 재생에는 영향이 없다 */
export function setProcessPriority(pid: number | undefined, priority: number): void {
  if (!pid) return
  try {
    setPriority(pid, priority)
  } catch {
    /* 무시 */
  }
}

export const PRIORITY = {
  background: constants.priority.PRIORITY_BELOW_NORMAL,
  playback: constants.priority.PRIORITY_ABOVE_NORMAL
} as const

export function spawnFfmpeg(args: string[]): ChildProcessWithoutNullStreams {
  return spawn(FFMPEG_PATH, args, { windowsHide: true })
}

function collect(bin: string, args: string[], timeoutMs?: number, lowPriority = false): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { windowsHide: true })
    if (lowPriority) setProcessPriority(proc.pid, PRIORITY.background)
    const out: Buffer[] = []
    const err: Buffer[] = []
    const timer = timeoutMs ? setTimeout(() => proc.kill('SIGKILL'), timeoutMs) : null
    proc.stdout.on('data', (d: Buffer) => out.push(d))
    proc.stderr.on('data', (d: Buffer) => err.push(d))
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (timer) clearTimeout(timer)
      if (code === 0) resolve(Buffer.concat(out))
      else reject(new Error(Buffer.concat(err).toString('utf8').slice(-2000) || `exit ${code}`))
    })
  })
}
