import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, screen, type BrowserWindow, type Rectangle } from 'electron'
import { isFullscreen } from './fullscreen'

interface SavedWindow {
  bounds: Rectangle
  maximized: boolean
}

const file = (): string => join(app.getPath('userData'), 'window.json')

function read(): SavedWindow | null {
  try {
    if (!existsSync(file())) return null
    const data = JSON.parse(readFileSync(file(), 'utf8')) as SavedWindow
    const b = data.bounds
    if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite) || b.width < 100 || b.height < 100) return null
    return { bounds: b, maximized: !!data.maximized }
  } catch {
    return null
  }
}

/** 창이 어느 모니터의 작업 영역과도 충분히 겹치지 않으면 주 모니터 안으로 옮긴다 */
export function clampToScreen(bounds: Rectangle): Rectangle {
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea
    const w = Math.min(bounds.x + bounds.width, a.x + a.width) - Math.max(bounds.x, a.x)
    const h = Math.min(bounds.y + bounds.height, a.y + a.height) - Math.max(bounds.y, a.y)
    return w >= 80 && h >= 40
  })
  if (visible) return bounds
  const a = screen.getPrimaryDisplay().workArea
  const width = Math.min(bounds.width, a.width)
  const height = Math.min(bounds.height, a.height)
  return { x: a.x + Math.round((a.width - width) / 2), y: a.y + Math.round((a.height - height) / 2), width, height }
}

export function loadWindowState(): SavedWindow | null {
  const saved = read()
  return saved ? { ...saved, bounds: clampToScreen(saved.bounds) } : null
}

/** 크기·위치·최대화가 바뀔 때마다 저장한다. 전체화면일 때는 전체화면 전 크기를 저장한다 */
export function trackWindowState(win: BrowserWindow): void {
  let timer: NodeJS.Timeout | null = null
  const save = (): void => {
    if (win.isDestroyed() || win.isMinimized() || isFullscreen(win)) return
    const data: SavedWindow = { bounds: win.getNormalBounds(), maximized: win.isMaximized() }
    try {
      writeFileSync(file(), JSON.stringify(data))
    } catch {
      /* 저장 못 해도 다음 실행은 기본 크기로 열린다 */
    }
  }
  const later = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(save, 400)
  }
  win.on('resize', later)
  win.on('move', later)
  win.on('maximize', later)
  win.on('unmaximize', later)
  win.on('close', save)
}
