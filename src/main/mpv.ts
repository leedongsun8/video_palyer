import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { connect, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app, type BrowserWindow } from 'electron'
import { demuxerLavfOptions, emptyMpvState, mpvArgs, mpvVolume, type MpvCommand, type MpvState, type MpvView } from '@shared/mpv'
import type { PlaybackStats } from '@shared/types'
import { sampleCpuLoad } from './cpuLoad'

const OBSERVED = ['time-pos', 'duration', 'pause', 'eof-reached', 'seeking', 'paused-for-cache', 'dwidth', 'dheight'] as const
const TIME_INTERVAL_MS = 100

function mpvPath(): string {
  if (process.env['VP_MPV']) return process.env['VP_MPV']
  if (process.platform !== 'win32') return 'mpv'
  const bundled = app.isPackaged ? join(process.resourcesPath, 'mpv', 'mpv.exe') : join(app.getAppPath(), 'vendor', 'mpv', 'mpv.exe')
  return existsSync(bundled) ? bundled : 'mpv'
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** 앱이 켜져 있는 동안 mpv 하나를 띄워 두고 IPC로 조작한다 */
export class MpvEngine {
  private proc: ChildProcess | null = null
  private socket: Socket | null = null
  private ready: Promise<void> | null = null
  private nextRequest = 1
  private pending = new Map<number, (data: unknown) => void>()
  private state: MpvState = emptyMpvState()
  private path: string | null = null
  /** loadfile 뒤 새 파일이 시작되기 전까지 이전 파일의 알림을 무시한다 */
  private awaitingStart = false
  private entry: number | null = null
  private started: number | null = null
  private loaded = false
  private pendingSeek: { time: number; seq: number } | null = null
  private seekSeq = 0
  private audio = 1
  private lastEmit = 0
  private emitTimer: NodeJS.Timeout | null = null
  private queue: Promise<void> = Promise.resolve()
  private closed = false
  private remembered: Partial<Record<MpvCommand['type'], MpvCommand>> = {}

  constructor(
    private win: BrowserWindow,
    private hwdec: boolean,
    private onState: (state: MpvState) => void
  ) {}

  start(): Promise<void> {
    this.ready ??= this.launch().catch((e: unknown) => {
      this.ready = null
      throw e
    })
    return this.ready
  }

  private async launch(): Promise<void> {
    const name = `sage-mpv-${process.pid}-${Date.now()}`
    const ipc = process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : join(tmpdir(), `${name}.sock`)
    // 개발용 Linux에서는 mpv 화면이 조작 화면을 덮으므로 그리지 않는다
    const wid = process.platform === 'win32' ? String(this.win.getNativeWindowHandle().readUInt32LE(0)) : null
    const proc = spawn(
      mpvPath(),
      mpvArgs({ ipc, wid, hwdec: this.hwdec, silent: !!process.env['VP_USER_DATA'], platform: process.platform }),
      { stdio: ['ignore', 'pipe', 'pipe'] }
    )
    this.proc = proc
    let failed: Error | null = null
    proc.on('error', (e) => (failed = e))
    proc.stdout?.on('data', (d: Buffer) => console.error('[mpv]', d.toString().trim()))
    proc.stderr?.on('data', (d: Buffer) => console.error('[mpv]', d.toString().trim()))
    proc.on('exit', (code) => {
      if (this.proc !== proc) return
      this.proc = null
      this.socket?.destroy()
      this.socket = null
      this.ready = null
      for (const done of this.pending.values()) done(undefined)
      this.pending.clear()
      if (!this.closed && this.path) {
        this.path = null
        this.update({ error: `mpv exited (${code})`, paused: true })
      }
    })

    let socket: Socket | null = null
    for (let i = 0; i < 200 && !socket; i++) {
      if (failed) throw failed
      if (proc.exitCode !== null) throw new Error(`mpv exited (${proc.exitCode})`)
      socket = await new Promise<Socket | null>((resolve) => {
        const s = connect(ipc)
        s.once('connect', () => resolve(s))
        s.once('error', () => resolve(null))
      })
      if (!socket) await sleep(50)
    }
    if (!socket) {
      proc.kill()
      throw new Error('mpv did not respond')
    }
    this.socket = socket
    let buffer = ''
    socket.setEncoding('utf8')
    socket.on('error', () => undefined)
    socket.on('data', (chunk: string) => {
      buffer += chunk
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (line) this.handle(line)
      }
    })
    OBSERVED.forEach((prop, i) => this.send(['observe_property', i + 1, prop]))
    for (const cmd of Object.values(this.remembered)) this.apply(cmd)
  }

  private send(command: unknown[], onReply?: (data: unknown) => void): Promise<unknown> {
    const socket = this.socket
    if (!socket) return Promise.resolve(undefined)
    const id = this.nextRequest++
    return new Promise((resolve) => {
      // 같은 묶음으로 온 다음 이벤트보다 먼저 처리되도록 응답을 받는 자리에서 부른다
      this.pending.set(id, (data) => {
        onReply?.(data)
        resolve(data)
      })
      socket.write(JSON.stringify({ command, request_id: id }) + '\n')
    })
  }

  private set(prop: string, value: unknown): void {
    void this.send(['set_property', prop, value])
  }

  private handle(line: string): void {
    let msg: {
      event?: string
      name?: string
      data?: unknown
      request_id?: number
      reason?: string
      file_error?: string
      playlist_entry_id?: number
    }
    try {
      msg = JSON.parse(line)
    } catch {
      return
    }
    if (msg.request_id) {
      this.pending.get(msg.request_id)?.(msg.data)
      this.pending.delete(msg.request_id)
      return
    }
    if (!this.path) return
    switch (msg.event) {
      case 'start-file':
        this.started = msg.playlist_entry_id ?? null
        if (this.entry !== null && this.started === this.entry) this.awaitingStart = false
        break
      case 'file-loaded':
        if (!this.awaitingStart) {
          this.loaded = true
          this.set('aid', this.audio)
          if (this.pendingSeek) this.seekTo(this.pendingSeek.time, this.pendingSeek.seq)
          this.pendingSeek = null
          void this.syncLoaded(this.state.id)
        }
        break
      case 'playback-restart':
        if (!this.awaitingStart && this.loaded) void this.syncRestart(this.state.id, this.seekSeq)
        break
      case 'end-file':
        if (msg.reason === 'error' && !this.awaitingStart) {
          this.path = null
          this.update({ error: msg.file_error ?? 'playback error', paused: true })
        }
        break
      case 'property-change':
        if (!this.awaitingStart && this.loaded) this.onProperty(msg.name ?? '', msg.data)
        break
    }
  }

  private async syncLoaded(id: number): Promise<void> {
    const [duration, paused] = await Promise.all(['duration', 'pause'].map((p) => this.send(['get_property', p])))
    if (id !== this.state.id || !this.path) return
    this.update({
      duration: typeof duration === 'number' ? duration : this.state.duration,
      paused: typeof paused === 'boolean' ? paused : this.state.paused
    })
  }

  private async syncRestart(id: number, seq: number): Promise<void> {
    // 파일을 막 연 직후에는 이전 영상의 크기가 남아 있어 첫 장면이 준비된 뒤에 읽는다
    const [time, width, height] = await Promise.all(
      ['time-pos', 'dwidth', 'dheight'].map((p) => this.send(['get_property', p]))
    )
    if (id !== this.state.id || !this.path) return
    this.update({
      ready: true,
      seeking: false,
      seekDone: seq,
      ...(typeof time === 'number' ? { time } : {}),
      ...(typeof width === 'number' && typeof height === 'number' ? { width, height } : {})
    })
  }

  private onProperty(name: string, data: unknown): void {
    switch (name) {
      case 'time-pos':
        if (typeof data === 'number') this.update({ time: data }, true)
        break
      case 'duration':
        if (typeof data === 'number') this.update({ duration: data })
        break
      case 'pause':
        if (typeof data === 'boolean') this.update({ paused: data })
        break
      case 'eof-reached':
        if (typeof data === 'boolean') this.update({ ended: data })
        break
      case 'seeking':
        if (typeof data === 'boolean') this.update({ seeking: data })
        break
      case 'paused-for-cache':
        if (typeof data === 'boolean') this.update({ buffering: data })
        break
      case 'dwidth':
        if (typeof data === 'number' && this.state.ready) this.update({ width: data })
        break
      case 'dheight':
        if (typeof data === 'number' && this.state.ready) this.update({ height: data })
        break
    }
  }

  private update(patch: Partial<MpvState>, lazy = false): void {
    this.state = { ...this.state, ...patch }
    const wait = TIME_INTERVAL_MS - (Date.now() - this.lastEmit)
    if (lazy && wait > 0) {
      this.emitTimer ??= setTimeout(() => this.emit(), wait)
      return
    }
    this.emit()
  }

  private emit(): void {
    if (this.emitTimer) clearTimeout(this.emitTimer)
    this.emitTimer = null
    this.lastEmit = Date.now()
    if (!this.closed) this.onState(this.state)
  }

  command(cmd: MpvCommand): void {
    if (cmd.type === 'volume' || cmd.type === 'speed' || cmd.type === 'view') this.remembered[cmd.type] = cmd
    this.queue = this.queue.then(async () => {
      if (this.closed) return
      try {
        await this.start()
        this.apply(cmd)
      } catch (e) {
        if (cmd.type === 'load') {
          this.state = { ...emptyMpvState(cmd.id), error: e instanceof Error ? e.message : String(e) }
          this.emit()
        }
      }
    })
  }

  private apply(cmd: MpvCommand): void {
    switch (cmd.type) {
      case 'load':
        this.path = cmd.path
        this.awaitingStart = true
        this.entry = null
        this.loaded = false
        this.pendingSeek = null
        this.seekSeq = 0
        this.audio = 1
        this.state = { ...emptyMpvState(cmd.id), time: cmd.start, paused: !cmd.autoplay }
        this.emit()
        // loadfile 전에 넣어야 이번 파일의 타임스탬프 생성에 쓰인다
        this.set('demuxer-lavf-o', demuxerLavfOptions(cmd.path))
        this.set('start', cmd.start > 0 ? String(cmd.start) : 'none')
        this.set('pause', !cmd.autoplay)
        void this.send(['loadfile', cmd.path, 'replace'], (data) => {
          if (cmd.id !== this.state.id || !this.path) return
          const entry = (data as { playlist_entry_id?: number } | undefined)?.playlist_entry_id
          if (entry === undefined) {
            this.path = null
            this.update({ error: 'playback error', paused: true })
            return
          }
          this.entry = entry
          if (this.started === entry) this.awaitingStart = false
        })
        break
      case 'stop':
        this.path = null
        this.state = emptyMpvState(cmd.id)
        void this.send(['stop'])
        this.emit()
        break
      case 'pause':
        if (this.state.ended && !cmd.paused) void this.send(['seek', 0, 'absolute+exact'])
        this.set('pause', cmd.paused)
        break
      case 'seek':
        if (!this.path) break
        if (this.loaded) this.seekTo(cmd.time, cmd.seq)
        else this.pendingSeek = { time: cmd.time, seq: cmd.seq }
        break
      case 'speed':
        this.set('speed', cmd.rate)
        break
      case 'volume':
        this.set('volume', mpvVolume(cmd.volume))
        this.set('mute', cmd.muted)
        break
      case 'audio':
        this.audio = cmd.index + 1
        if (this.loaded) this.set('aid', this.audio)
        break
      case 'view':
        this.setView(cmd.view)
        break
    }
  }

  private seekTo(time: number, seq: number): void {
    const id = this.state.id
    void this.send(['seek', time, 'absolute+exact'], () => {
      if (id === this.state.id) this.seekSeq = seq
    })
  }

  private setView(v: MpvView): void {
    this.set('video-margin-ratio-left', v.left)
    this.set('video-margin-ratio-top', v.top)
    this.set('video-margin-ratio-right', v.right)
    this.set('video-margin-ratio-bottom', v.bottom)
    this.set('video-zoom', v.zoom)
    this.set('video-pan-x', v.panX)
    this.set('video-pan-y', v.panY)
  }

  setHwdec(on: boolean): void {
    this.hwdec = on
    if (this.socket) this.set('hwdec', on ? 'auto-safe' : 'no')
  }

  async stats(): Promise<PlaybackStats> {
    const cpu = sampleCpuLoad()
    if (!this.socket || !this.path) return { cpu, decoder: null, dropped: 0, fps: 0 }
    const [decoder, dropped, decoderDropped, fps] = await Promise.all(
      ['hwdec-current', 'frame-drop-count', 'decoder-frame-drop-count', 'estimated-vf-fps'].map((p) =>
        this.send(['get_property', p])
      )
    )
    const num = (v: unknown): number => (typeof v === 'number' ? v : 0)
    return {
      cpu,
      decoder: typeof decoder === 'string' ? decoder : null,
      dropped: num(dropped) + num(decoderDropped),
      fps: num(fps)
    }
  }

  /** 파일을 지우기 전에 mpv가 그 파일을 놓게 한다 */
  async release(path: string): Promise<void> {
    await this.queue
    if (this.path === path) {
      this.path = null
      this.state = emptyMpvState(this.state.id)
      await this.send(['stop'])
      this.emit()
    }
    if (this.path || !this.socket) return
    for (let i = 0; i < 40; i++) {
      if ((await this.send(['get_property', 'idle-active'])) !== false) return
      await sleep(25)
    }
  }

  close(): void {
    this.closed = true
    if (this.emitTimer) clearTimeout(this.emitTimer)
    this.socket?.destroy()
    this.proc?.kill()
    this.proc = null
  }
}
