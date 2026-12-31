import { BrowserWindow, screen } from 'electron'
import { isFullscreen } from './fullscreen'
import { grabOffset, snapTarget, type Point, type Rect } from './windowSnap'

interface Size {
  width: number
  height: number
}

interface Session {
  win: BrowserWindow
  size: Size
  timer: NodeJS.Timeout
}

let session: Session | null = null
/** 좌우 반 화면으로 붙인 창. 다시 끌면 붙이기 전 크기로 돌아간다 */
let snapped: { win: BrowserWindow; rect: Rect; restore: Size } | null = null

function nearlySame(a: Rect, b: Rect): boolean {
  return (
    Math.abs(a.x - b.x) <= 2 &&
    Math.abs(a.y - b.y) <= 2 &&
    Math.abs(a.width - b.width) <= 2 &&
    Math.abs(a.height - b.height) <= 2
  )
}

/**
 * 화면 배율에 따라 setBounds로 지정한 크기와 실제 크기가 1~2px 어긋난다.
 * 그대로 두면 끌 때마다 창이 조금씩 커지므로, 어긋난 만큼을 창마다 기억해 두고 빼서 요청한다.
 */
const sizeError = new WeakMap<BrowserWindow, Size>()
const MAX_SIZE_ERROR = 4

function sizeOnly(r: Size): Size {
  return { width: r.width, height: r.height }
}

function stopSession(): Session | null {
  const s = session
  if (s) clearInterval(s.timer)
  session = null
  return s
}

/**
 * 창 끌기를 시작한다. grab은 마우스를 처음 누른 화면 좌표.
 * 이후 커서 위치를 직접 따라가므로 renderer는 시작과 끝만 알려주면 된다.
 * 전체화면과 최대화에서는 영상 끌기로 창을 움직이지 않는다. 반 화면은 원래 크기로 돌아가며 따라온다.
 */
export async function startWindowDrag(win: BrowserWindow, grab: Point): Promise<void> {
  if (isFullscreen(win) || win.isMaximized()) return
  stopSession()
  // 끌기로 판정될 때는 이미 커서가 몇 px 움직였으므로, 처음 누른 지점을 기준으로 잡는다
  const cursor = grab
  const from = win.getBounds()
  let size: Size
  let offset: Point

  if (snapped?.win === win && nearlySame(from, snapped.rect)) {
    size = snapped.restore
    offset = grabOffset(cursor, from, size)
  } else {
    size = sizeOnly(from)
    offset = { x: cursor.x - from.x, y: cursor.y - from.y }
  }
  snapped = null

  const follow = (): void => {
    if (win.isDestroyed()) {
      stopSession()
      return
    }
    const c = screen.getCursorScreenPoint()
    const err = sizeError.get(win) ?? { width: 0, height: 0 }
    // 크기까지 매번 지정해야 배율이 다른 모니터를 오갈 때 창 크기가 변하지 않는다
    win.setBounds({
      x: c.x - offset.x,
      y: c.y - offset.y,
      width: size.width - err.width,
      height: size.height - err.height
    })
    const got = win.getBounds()
    const dw = got.width - size.width
    const dh = got.height - size.height
    if ((dw || dh) && Math.abs(dw) <= MAX_SIZE_ERROR && Math.abs(dh) <= MAX_SIZE_ERROR) {
      sizeError.set(win, { width: err.width + dw, height: err.height + dh })
    }
  }
  follow()
  session = { win, size, timer: setInterval(follow, 16) }
}

/** 창 끌기를 끝낸다. 놓은 곳이 화면 가장자리면 최대화하거나 반 화면으로 붙인다. */
export function endWindowDrag(win: BrowserWindow): void {
  const s = stopSession()
  if (!s || s.win !== win || win.isDestroyed()) return

  const target = snapTarget(screen.getCursorScreenPoint(), screen.getAllDisplays())
  if (!target) return
  if (target.kind === 'maximize') {
    win.maximize()
  } else {
    win.setBounds(target.rect)
    snapped = { win, rect: win.getBounds(), restore: s.size }
  }
}
