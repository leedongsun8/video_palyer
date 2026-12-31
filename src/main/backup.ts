import { existsSync, mkdirSync, promises as fs } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, shell } from 'electron'
import { autoBackupName, backupHasContent, backupsToDelete, makeBackup, parseBackup } from '@shared/backup'
import { catalogFilterCount } from '@shared/filters'
import type { BackupResult } from '@shared/types'
import {
  getAllTagsByFingerprint,
  getFilterCatalog,
  replaceTagsByFingerprint,
  setFilterCatalog
} from './store'

const backupDir = (): string => join(app.getPath('userData'), 'backups')

function currentBackupText(): string {
  return JSON.stringify(makeBackup(getFilterCatalog(), getAllTagsByFingerprint()), null, 2)
}

/** 실행할 때 하루에 한 번, 최근 7개만 남기고 자동으로 백업한다 */
export async function runAutoBackup(): Promise<void> {
  try {
    const catalog = getFilterCatalog()
    if (!backupHasContent(catalog, getAllTagsByFingerprint())) return
    const dir = backupDir()
    mkdirSync(dir, { recursive: true })
    const file = join(dir, autoBackupName())
    if (!existsSync(file)) await fs.writeFile(file, currentBackupText(), 'utf8')
    for (const old of backupsToDelete(await fs.readdir(dir))) await fs.unlink(join(dir, old)).catch(() => undefined)
  } catch {
    /* 백업이 안 돼도 앱은 쓸 수 있어야 한다 */
  }
}

export async function exportBackup(win: BrowserWindow): Promise<BackupResult> {
  const day = new Date().toISOString().slice(0, 10)
  const result = await dialog.showSaveDialog(win, {
    defaultPath: `sage-backup-${day}.json`,
    filters: [{ name: 'Sage backup', extensions: ['json'] }]
  })
  if (result.canceled || !result.filePath) return { ok: false, canceled: true }
  try {
    await fs.writeFile(result.filePath, currentBackupText(), 'utf8')
    return { ok: true, path: result.filePath }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}

/** 백업 파일의 필터/태그/영상별 태그로 현재 내용을 바꾼다 */
export async function importBackup(win: BrowserWindow): Promise<BackupResult> {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'Sage backup', extensions: ['json'] }]
  })
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true }
  try {
    const parsed = parseBackup(await fs.readFile(result.filePaths[0], 'utf8'))
    if (!parsed) return { ok: false, message: 'invalid' }
    setFilterCatalog(parsed.catalog)
    replaceTagsByFingerprint(parsed.tags)
    return { ok: true, filters: catalogFilterCount(parsed.catalog), videos: Object.keys(parsed.tags).length }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) }
  }
}

export async function openBackupFolder(): Promise<void> {
  mkdirSync(backupDir(), { recursive: true })
  await shell.openPath(backupDir())
}
