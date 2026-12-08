import { app, type BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import { IPC } from '@shared/ipc'
import type { UpdateStatus } from '@shared/types'

const { autoUpdater } = electronUpdater

let window: BrowserWindow | null = null
let status: UpdateStatus = { state: 'idle' }

function emit(next: UpdateStatus): void {
  status = next
  window?.webContents.send(IPC.onUpdateStatus, status)
}

/**
 * GitHub Releases(electron-builder.yml의 publish 설정)에서 새 버전을 확인한다.
 * 개발 모드(패키징 전)에서는 동작하지 않는다.
 */
export function initUpdater(win: BrowserWindow): void {
  window = win
  if (!app.isPackaged) {
    status = { state: 'disabled' }
    return
  }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('checking-for-update', () => emit({ state: 'checking' }))
  autoUpdater.on('update-available', (info) => emit({ state: 'available', version: info.version }))
  autoUpdater.on('update-not-available', () => emit({ state: 'not-available' }))
  autoUpdater.on('download-progress', (p) => emit({ state: 'downloading', percent: p.percent }))
  autoUpdater.on('update-downloaded', (info) =>
    emit({ state: 'downloaded', version: info.version })
  )
  autoUpdater.on('error', (err) => emit({ state: 'error', message: err.message }))

  setTimeout(() => void checkForUpdates(), 5000)
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  if (!app.isPackaged) return { state: 'disabled' }
  try {
    await autoUpdater.checkForUpdates()
  } catch (e) {
    emit({ state: 'error', message: e instanceof Error ? e.message : String(e) })
  }
  return status
}

export function installUpdate(): void {
  if (status.state === 'downloaded') autoUpdater.quitAndInstall()
}
