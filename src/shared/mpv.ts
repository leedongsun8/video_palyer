/** mpv 재생 엔진과 주고받는 값과 계산 */

export interface MpvState {
  /** 이 상태가 속한 재생. 이전 파일의 늦은 알림을 거르는 데 쓴다 */
  id: number
  time: number
  duration: number
  paused: boolean
  ready: boolean
  buffering: boolean
  seeking: boolean
  /** 마지막으로 끝난 탐색 번호. 탐색 직전의 위치 알림을 거른다 */
  seekDone: number
  ended: boolean
  width: number
  height: number
  error: string | null
}

export type MpvCommand =
  | { type: 'load'; id: number; path: string; start: number; autoplay: boolean }
  | { type: 'stop'; id: number }
  | { type: 'pause'; paused: boolean }
  | { type: 'seek'; time: number; seq: number }
  | { type: 'speed'; rate: number }
  | { type: 'volume'; volume: number; muted: boolean }
  | { type: 'audio'; index: number }
  | { type: 'view'; view: MpvView }

/** 창 안에서 영상을 그릴 영역과 확대 상태 */
export interface MpvView {
  left: number
  top: number
  right: number
  bottom: number
  zoom: number
  panX: number
  panY: number
}

export function emptyMpvState(id = 0): MpvState {
  return {
    id,
    time: 0,
    duration: 0,
    paused: true,
    ready: false,
    buffering: false,
    seeking: false,
    seekDone: 0,
    ended: false,
    width: 0,
    height: 0,
    error: null
  }
}

/** mpv 음량은 세제곱 곡선이라, 예전 재생과 같은 크기가 나도록 되돌린다 */
export function mpvVolume(volume: number): number {
  const v = Math.min(1, Math.max(0, volume))
  return Math.round(Math.cbrt(v) * 1000) / 10
}

interface Size {
  width: number
  height: number
}

const ratio = (n: number): number => Math.min(0.99, Math.max(0, Number.isFinite(n) ? n : 0))

/**
 * 화면 영역(stage)과 확대 상태를 mpv 값으로 바꾼다.
 * 확대는 왼쪽 위 기준 translate(x, y) scale(scale)이고, mpv는 가운데 기준으로 키운 뒤 옮긴다.
 */
export function mpvView(
  win: Size,
  stage: { x: number; y: number; width: number; height: number },
  video: Size,
  zoom: { scale: number; x: number; y: number }
): MpvView {
  const view: MpvView = {
    left: ratio(stage.x / win.width),
    top: ratio(stage.y / win.height),
    right: ratio((win.width - stage.x - stage.width) / win.width),
    bottom: ratio((win.height - stage.y - stage.height) / win.height),
    zoom: 0,
    panX: 0,
    panY: 0
  }
  if (zoom.scale <= 1 || video.width <= 0 || video.height <= 0 || stage.width <= 0 || stage.height <= 0) return view
  const fit = Math.min(stage.width / video.width, stage.height / video.height)
  const w = video.width * fit
  const h = video.height * fit
  const sw = w * zoom.scale
  const sh = h * zoom.scale
  const left = zoom.x + ((stage.width - w) / 2) * zoom.scale
  const top = zoom.y + ((stage.height - h) / 2) * zoom.scale
  view.zoom = Math.log2(zoom.scale)
  view.panX = (left - (stage.width - sw) / 2) / sw
  view.panY = (top - (stage.height - sh) / 2) / sh
  return view
}

/** AVI에는 프레임마다의 표시 시각이 없다. mpv는 오래 떠 있으므로 다른 파일을 열 때는 비운다 */
export function demuxerLavfOptions(path: string): string {
  return /\.avi$/i.test(path) ? 'fflags=+genpts' : ''
}

export function mpvArgs(opts: { ipc: string; wid: string | null; hwdec: boolean; silent: boolean; platform: string }): string[] {
  const args = [
    '--no-config',
    '--idle=yes',
    '--keep-open=yes',
    '--osc=no',
    '--osd-level=0',
    '--input-default-bindings=no',
    '--input-vo-keyboard=no',
    '--input-cursor=no',
    '--input-media-keys=no',
    '--cursor-autohide=no',
    '--ytdl=no',
    '--sid=no',
    '--sub-auto=no',
    '--audio-file-auto=no',
    '--cover-art-auto=no',
    '--audio-display=no',
    '--hr-seek=yes',
    '--volume-max=100',
    `--hwdec=${opts.hwdec ? 'auto-safe' : 'no'}`,
    `--input-ipc-server=${opts.ipc}`,
    '--msg-level=all=warn'
  ]
  if (opts.wid) args.push(`--wid=${opts.wid}`, '--force-window=immediate')
  else args.push('--vo=null')
  if (opts.platform === 'win32') args.push('--media-controls=no', '--taskbar-progress=no')
  if (opts.silent) args.push('--ao=null')
  return args
}
