import { app, type BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import { IPC } from '@shared/ipc'
import { effectiveUpdateChannel, type UpdateChannel, type UpdateStatus } from '@shared/types'
import { getSettings } from './store'
import { reduceUpdateStatus, type UpdateEvent } from './updateNotice'

const { autoUpdater } = electronUpdater

/** 알림이 떠 있는 동안 더 새 버전이 나왔는지 다시 보는 간격 */
const RECHECK_MS = 2 * 60 * 1000

let window: BrowserWindow | null = null
let status: UpdateStatus = { state: 'idle' }
let downloadedVersion: string | null = null
let checkPromise: Promise<UpdateStatus> | null = null

function emit(next: UpdateStatus): void {
  status = next
  window?.webContents.send(IPC.onUpdateStatus, status)
}

function apply(event: UpdateEvent): void {
  const next = reduceUpdateStatus(status, downloadedVersion, event)
  downloadedVersion = next.downloadedVersion
  emit(next.status)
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
  apply({ type: 'reset' })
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

  autoUpdater.on('checking-for-update', () => apply({ type: 'checking' }))
  autoUpdater.on('update-available', (info) => apply({ type: 'available', version: info.version }))
  autoUpdater.on('update-not-available', () => apply({ type: 'not-available' }))
  autoUpdater.on('download-progress', (p) => apply({ type: 'downloading', percent: p.percent }))
  autoUpdater.on('update-downloaded', (info) => apply({ type: 'downloaded', version: info.version }))
  autoUpdater.on('error', (err) => apply({ type: 'error', message: err.message }))

  setTimeout(() => void checkForUpdates(), 3000)
  setInterval(() => void checkForUpdates(), RECHECK_MS)
}

async function doCheck(): Promise<UpdateStatus> {
  try {
    const result = await autoUpdater.checkForUpdates()
    if (result?.downloadPromise) await result.downloadPromise
  } catch (e) {
    apply({ type: 'error', message: e instanceof Error ? e.message : String(e) })
  }
  return status
}

export function checkForUpdates(): Promise<UpdateStatus> {
  if (!app.isPackaged) return Promise.resolve({ state: 'disabled' })
  checkPromise ??= doCheck().finally(() => {
    checkPromise = null
  })
  return checkPromise
}

/** 설치하기 전에 최신 버전을 다시 확인하고, 더 새 버전이 있으면 그걸 받은 뒤 설치한다 */
export async function installUpdate(): Promise<void> {
  await checkForUpdates()
  if (status.state === 'downloaded') autoUpdater.quitAndInstall()
}
