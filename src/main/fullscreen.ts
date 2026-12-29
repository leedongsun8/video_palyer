import type { BrowserWindow } from 'electron'

const active = new WeakSet<BrowserWindow>()

/** 투명한 Windows 창에서는 전체화면 중에도 isFullScreen()이 false라서 이벤트로 따로 기억한다 */
export function trackFullscreen(win: BrowserWindow): void {
  win.on('enter-full-screen', () => active.add(win))
  win.on('leave-full-screen', () => active.delete(win))
}

export function isFullscreen(win: BrowserWindow): boolean {
  return active.has(win) || win.isFullScreen()
}

export function setFullscreen(win: BrowserWindow, value: boolean): void {
  // 전체화면으로 바뀌며 생기는 resize가 이벤트보다 먼저 올 수 있다
  if (value) active.add(win)
  win.setFullScreen(value)
}
