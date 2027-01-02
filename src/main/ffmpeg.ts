import { spawn } from 'node:child_process'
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

/** lowPriority: 재생을 방해하지 않도록 백그라운드 우선순위로 실행 */
export function runFfmpegBinary(
  args: string[],
  timeoutMs?: number,
  lowPriority = false,
  signal?: AbortSignal
): Promise<Buffer> {
  return collect(FFMPEG_PATH, args, timeoutMs, lowPriority, signal)
}

/** JPEG와 함께 showinfo 같은 stderr가 필요할 때 */
export async function runFfmpegCapture(
  args: string[],
  timeoutMs?: number,
  lowPriority = false,
  signal?: AbortSignal
): Promise<{ stdout: Buffer; stderr: string }> {
  return collectDetailed(FFMPEG_PATH, args, timeoutMs, lowPriority, signal)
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
  background: constants.priority.PRIORITY_BELOW_NORMAL
} as const

function collect(
  bin: string,
  args: string[],
  timeoutMs?: number,
  lowPriority = false,
  signal?: AbortSignal
): Promise<Buffer> {
  return collectDetailed(bin, args, timeoutMs, lowPriority, signal).then((r) => r.stdout)
}

function collectDetailed(
  bin: string,
  args: string[],
  timeoutMs?: number,
  lowPriority = false,
  signal?: AbortSignal
): Promise<{ stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { windowsHide: true })
    if (lowPriority) setProcessPriority(proc.pid, PRIORITY.background)
    const out: Buffer[] = []
    const err: Buffer[] = []
    const timer = timeoutMs ? setTimeout(() => proc.kill('SIGKILL'), timeoutMs) : null
    const onAbort = (): void => {
      proc.kill('SIGKILL')
    }
    if (signal) {
      if (signal.aborted) proc.kill('SIGKILL')
      else signal.addEventListener('abort', onAbort, { once: true })
    }
    proc.stdout.on('data', (d: Buffer) => out.push(d))
    proc.stderr.on('data', (d: Buffer) => err.push(d))
    proc.on('error', reject)
    proc.on('close', (code) => {
      if (timer) clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      const stderr = Buffer.concat(err).toString('utf8')
      if (code === 0) resolve({ stdout: Buffer.concat(out), stderr })
      else reject(new Error(stderr.slice(-2000) || `exit ${code}`))
    })
  })
}
