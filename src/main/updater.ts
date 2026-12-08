import { app, type BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import { IPC } from '@shared/ipc'
import { effectiveUpdateChannel, type UpdateChannel, type UpdateStatus } from '@shared/types'
import { getSettings } from './store'

const { autoUpdater } = electronUpdater

let window: BrowserWindow | null = null
let status: UpdateStatus = { state: 'idle' }

function emit(next: UpdateStatus): void {
  status = next
  window?.webContents.send(IPC.onUpdateStatus, status)
}

/**
 * - 정식(stable): GitHub의 최신 정식 Release만 본다.
 * - 테스트(beta): 테스트(pre-release)와 정식 중 가장 최근에 올라온 것을 본다.
 *   push할 때마다 .github/workflows/beta.yml이 테스트 버전을 올린다.
 * 정식으로 돌아가도 더 낮은 버전으로 내려가지는 않고, 다음 정식 버전이 나오면 그때 바뀐다.
 */
export function applyUpdateChannel(setting: UpdateChannel | null): void {
  autoUpdater.allowPrerelease = effectiveUpdateChannel(setting, app.getVersion()) === 'beta'
  autoUpdater.allowDowngrade = false
}

/** 개발 모드(패키징 전)에서는 동작하지 않는다 */
export function initUpdater(win: BrowserWindow): void {
  window = win
  if (!app.isPackaged) {
    status = { state: 'disabled' }
    return
  }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  applyUpdateChannel(getSettings().updateChannel)

  autoUpdater.on('checking-for-update', () => emit({ state: 'checking' }))
  autoUpdater.on('update-available', (info) => emit({ state: 'available', version: info.version }))
  autoUpdater.on('update-not-available', () => emit({ state: 'not-available' }))
  autoUpdater.on('download-progress', (p) => emit({ state: 'downloading', percent: p.percent }))
  autoUpdater.on('update-downloaded', (info) =>
    emit({ state: 'downloaded', version: info.version })
  )
  autoUpdater.on('error', (err) => emit({ state: 'error', message: err.message }))

  setTimeout(() => void checkForUpdates(), 3000)
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  if (!app.isPackaged) return { state: 'disabled' }
  // 이미 받아둔 업데이트가 있으면 다시 확인하지 않는다
  if (status.state === 'downloaded' || status.state === 'downloading') return status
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
