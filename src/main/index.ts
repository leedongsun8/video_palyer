import { promises as fs, existsSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron'
import { IPC } from '@shared/ipc'
import { isMediaPath, MEDIA_EXTENSIONS, SUBTITLE_EXTENSIONS } from '@shared/formats'
import type { FilterCatalog, SavedPlaylist, Settings } from '@shared/types'
import { getMediaInfo, handleMediaProtocol, killActiveStream, registerMediaScheme } from './media'
import { getThumbnail } from './thumbnails'
import { extractEmbeddedSubtitle, findExternalSubtitles, readSubtitleBytes } from './subtitles'
import {
  clearResume,
  clearSeen,
  flushStoreSync,
  getFilterCatalog,
  getResume,
  getPlaylist,
  getSeen,
  getSettings,
  getVideoTags,
  initStore,
  markSeen,
  savePlaylist,
  setFilterCatalog,
  setResume,
  setSettings
} from './store'
import { assignVideoTags, syncTagsForPaths } from './tags'
import { trashMedia } from './trash'
import { applyUpdateChannel, checkForUpdates, initUpdater, installUpdate } from './updater'
import { endWindowDrag, startWindowDrag } from './windowDrag'

// E2E 테스트가 실제 사용자 설정/이어보기 기록을 건드리지 않도록 분리
if (process.env['VP_USER_DATA']) app.setPath('userData', process.env['VP_USER_DATA'])

registerMediaScheme()

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let mainWindow: BrowserWindow | null = null
  // 화면이 준비되기 전에 들어온 파일(더블클릭으로 실행 등). 화면이 준비되면 가져간다.
  let pendingFiles = filesFromArgv(process.argv)

  app.on('second-instance', (_e, argv) => {
    const files = filesFromArgv(argv)
    if (!mainWindow) {
      pendingFiles.push(...files)
      return
    }
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
    if (files.length) mainWindow.webContents.send(IPC.onOpenFiles, files)
  })

  app.whenReady().then(() => {
    nativeTheme.themeSource = 'dark'
    Menu.setApplicationMenu(null)
    initStore()
    handleMediaProtocol()
    registerIpc()
    mainWindow = createWindow()
    initUpdater(mainWindow)
  })

  app.on('window-all-closed', () => {
    killActiveStream()
    app.quit()
  })

  app.on('before-quit', () => killActiveStream())
  // before-quit은 창이 닫히기 전에 오므로, 창이 닫히며 보낸 이어보기 위치까지 받은 뒤 저장한다
  app.on('will-quit', () => flushStoreSync())

  function createWindow(): BrowserWindow {
    const win = new BrowserWindow({
      width: 1280,
      height: 760,
      minWidth: 480,
      minHeight: 320,
      show: false,
      backgroundColor: '#000000',
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#00000000', symbolColor: '#e6e6e6', height: 36 },
      // 설치본은 exe에 박힌 아이콘을 쓴다
      icon: app.isPackaged ? undefined : join(__dirname, '../../build/icon.png'),
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false
      }
    })

    win.once('ready-to-show', () => win.show())
    win.on('enter-full-screen', () => win.webContents.send(IPC.onFullscreenChange, true))
    win.on('leave-full-screen', () => win.webContents.send(IPC.onFullscreenChange, false))

    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://')) void shell.openExternal(url)
      return { action: 'deny' }
    })
    // 창에 파일을 떨어뜨렸을 때 페이지가 그 파일로 이동하지 않도록 막는다
    win.webContents.on('will-navigate', (e) => e.preventDefault())

    if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
      void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
      void win.loadFile(join(__dirname, '../renderer/index.html'))
    }
    return win
  }

  function registerIpc(): void {
    const win = (): BrowserWindow => mainWindow!

    ipcMain.handle(IPC.openFilesDialog, async () => {
      const result = await dialog.showOpenDialog(win(), {
        properties: ['openFile', 'multiSelections'],
        filters: [
          { name: 'Media', extensions: MEDIA_EXTENSIONS },
          { name: 'All files', extensions: ['*'] }
        ]
      })
      return result.canceled ? [] : result.filePaths
    })

    ipcMain.handle(IPC.openSubtitleDialog, async () => {
      const result = await dialog.showOpenDialog(win(), {
        properties: ['openFile'],
        filters: [{ name: 'Subtitles', extensions: SUBTITLE_EXTENSIONS }]
      })
      return result.canceled ? null : result.filePaths[0]
    })

    ipcMain.handle(IPC.expandPaths, (_e, paths: string[]) => expandPaths(paths))
    ipcMain.handle(IPC.probe, (_e, path: string) => getMediaInfo(path))
    ipcMain.handle(IPC.thumbnail, (_e, path: string, time: number) => getThumbnail(path, time))
    ipcMain.handle(IPC.readSubtitle, (_e, path: string) => readSubtitleBytes(path))
    ipcMain.handle(IPC.findSubtitle, (_e, path: string) => findExternalSubtitles(path))
    ipcMain.handle(IPC.extractSubtitle, (_e, path: string, index: number) =>
      extractEmbeddedSubtitle(path, index)
    )
    ipcMain.handle(IPC.getSettings, () => getSettings())
    ipcMain.handle(IPC.setSettings, (_e, patch: Partial<Settings>) => {
      const next = setSettings(patch)
      if ('updateChannel' in patch) {
        applyUpdateChannel(next.updateChannel)
        void checkForUpdates()
      }
      return next
    })
    ipcMain.handle(IPC.getResume, (_e, path: string) => getResume(path))
    ipcMain.handle(IPC.setResume, (_e, path: string, position: number, duration: number) =>
      setResume(path, { position, duration })
    )
    ipcMain.handle(IPC.clearResume, (_e, path: string) => clearResume(path))
    ipcMain.handle(IPC.getPlaylist, () => getPlaylist())
    ipcMain.handle(IPC.savePlaylist, (_e, next: SavedPlaylist) => savePlaylist(next))
    ipcMain.handle(IPC.getFilterCatalog, () => getFilterCatalog())
    ipcMain.handle(IPC.setFilterCatalog, (_e, next: FilterCatalog) => setFilterCatalog(next))
    ipcMain.handle(IPC.syncTagsForPaths, (_e, paths: string[]) => syncTagsForPaths(paths))
    ipcMain.handle(IPC.getVideoTags, (_e, path: string) => getVideoTags(path))
    ipcMain.handle(IPC.setVideoTags, (_e, path: string, tagIds: string[]) => assignVideoTags(path, tagIds))
    ipcMain.handle(IPC.getSeen, (_e, paths: string[]) => getSeen(paths))
    ipcMain.handle(IPC.markSeen, (_e, path: string) => markSeen(path))
    ipcMain.handle(IPC.clearSeen, (_e, paths: string[]) => clearSeen(paths))
    ipcMain.handle(IPC.trashMedia, (_e, path: string) => trashMedia(path))
    ipcMain.handle(IPC.showInFolder, (_e, path: string) => shell.showItemInFolder(path))
    ipcMain.handle(IPC.setFullscreen, (_e, value: boolean) => win().setFullScreen(value))
    ipcMain.handle(IPC.isFullscreen, () => win().isFullScreen())
    ipcMain.handle(IPC.setTitle, (_e, title: string) => win().setTitle(title))
    ipcMain.on(IPC.startWindowDrag, (e, x: number, y: number) => {
      const w = BrowserWindow.fromWebContents(e.sender)
      if (w && Number.isFinite(x) && Number.isFinite(y)) void startWindowDrag(w, { x, y })
    })
    ipcMain.on(IPC.endWindowDrag, (e) => {
      const w = BrowserWindow.fromWebContents(e.sender)
      if (w) endWindowDrag(w)
    })
    ipcMain.handle(IPC.getVersion, () => app.getVersion())
    ipcMain.handle(IPC.takePendingFiles, () => {
      const files = pendingFiles
      pendingFiles = []
      return files
    })
    ipcMain.handle(IPC.checkForUpdates, () => checkForUpdates())
    ipcMain.handle(IPC.installUpdate, () => installUpdate())
  }
}

function filesFromArgv(argv: string[]): string[] {
  const args = argv.slice(app.isPackaged ? 1 : 2)
  return args
    .filter((a) => !a.startsWith('-'))
    .map((a) => resolve(a))
    .filter((p) => existsSync(p) && statSync(p).isFile() && isMediaPath(p))
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** 파일과 폴더가 섞인 목록을 재생 가능한 파일 목록으로 펼친다 (폴더는 한 단계만) */
async function expandPaths(paths: string[]): Promise<string[]> {
  const out: string[] = []
  for (const p of paths) {
    try {
      const st = await fs.stat(p)
      if (st.isDirectory()) {
        const names = (await fs.readdir(p)).filter(isMediaPath).sort(collator.compare)
        out.push(...names.map((n) => join(p, n)))
      } else if (isMediaPath(p)) {
        out.push(p)
      }
    } catch {
      /* 접근할 수 없는 경로는 건너뛴다 */
    }
  }
  return out
}
