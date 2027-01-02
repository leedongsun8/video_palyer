import { appendFileSync, existsSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { loadWindowState, trackWindowState } from './windowState'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron'
import { IPC } from '@shared/ipc'
import { isMediaPath, MEDIA_EXTENSIONS, SUBTITLE_EXTENSIONS } from '@shared/formats'
import type { DeckState,  FilterCatalog, LockStatus, PasswordResult, SavedPlaylist, Settings } from '@shared/types'
import type { MpvCommand } from '@shared/mpv'
import { getMediaInfo } from './media'
import { MpvEngine } from './mpv'
import { getThumbnail, releaseThumbnail } from './thumbnails'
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
  getDeckState,
  setDeckState,
  initStore,
  markSeen,
  savePlaylist,
  setFilterCatalog,
  setResume,
  setSettings
} from './store'
import { assignVideoTags, getTagsForPath, syncTagsForPaths } from './tags'
import { addBookmark, getBookmarks, getBookmarksForPaths, removeBookmark, updateBookmark } from './bookmarks'
import { exportBackup, importBackup, openBackupFolder, runAutoBackup } from './backup'
import { isLockEnabled, MIN_PASSWORD_LENGTH, removePassword, savePassword, verifyPassword } from './lock'
import { expandPaths } from './expandPaths'
import { fileSizes, renameMedia } from './renameMedia'
import { searchActorsByCode } from './actorLookup'
import { trashMedia } from './trash'
import { applyUpdateChannel, checkForUpdates, initUpdater, installUpdate } from './updater'
import { endWindowDrag, startWindowDrag } from './windowDrag'
import { isFullscreen, setFullscreen, trackFullscreen } from './fullscreen'
import { watchVideoStack } from './winVideoStack'

// E2E 테스트가 실제 사용자 설정/이어보기 기록을 건드리지 않도록 분리
if (process.env['VP_USER_DATA']) app.setPath('userData', process.env['VP_USER_DATA'])

const TITLE_BAR = { color: '#00000000', symbolColor: '#e6e6e6', height: 36 }

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let mainWindow: BrowserWindow | null = null
  let player: MpvEngine | null = null
  // 화면이 준비되기 전에 들어온 파일(더블클릭으로 실행 등). 화면이 준비되면 가져간다.
  let pendingFiles = filesFromArgv(process.argv)
  /** 비밀번호를 설정했으면 실행 직후와 최소화한 뒤에는 잠긴다 */
  let locked = false
  /** 화면이 한 번이라도 대기 중인 파일을 가져갔는지(이후에는 풀릴 때 이벤트로 전달) */
  let rendererLoaded = false

  const lockStatus = (): LockStatus => ({ enabled: isLockEnabled(), locked })
  const setLocked = (value: boolean): void => {
    if (locked === value) return
    locked = value
    mainWindow?.webContents.send(IPC.onLockChange, locked)
  }
  const lockNow = (): void => {
    if (isLockEnabled()) setLocked(true)
  }
  const wrongPasswordDelay = (): Promise<void> => new Promise((r) => setTimeout(r, 700))

  app.on('second-instance', (_e, argv) => {
    const files = filesFromArgv(argv)
    if (!mainWindow) {
      pendingFiles.push(...files)
      return
    }
    if (!mainWindow.isVisible()) mainWindow.show()
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
    // 잠겨 있는 동안 온 파일은 풀린 뒤에 연다
    if (files.length && locked) pendingFiles.push(...files)
    else if (files.length) mainWindow.webContents.send(IPC.onOpenFiles, files)
  })

  const logStartup = (message: string): void => {
    console.error(message)
    try {
      appendFileSync(join(app.getPath('userData'), 'startup.log'), `${new Date().toISOString()} ${message}\n`)
    } catch {
      /* 로그를 못 남겨도 창은 띄운다 */
    }
  }

  app.whenReady().then(() => {
    try {
      nativeTheme.themeSource = 'dark'
      Menu.setApplicationMenu(null)
      initStore()
      locked = isLockEnabled()
      void runAutoBackup()
      registerIpc()
      logStartup(`[gpu] ${JSON.stringify(app.getGPUFeatureStatus())}`)
      const win = createWindow()
      mainWindow = win
      player = new MpvEngine(win, getSettings().gpuTranscode, (state) => {
        if (!win.isDestroyed()) win.webContents.send(IPC.onPlayerState, state)
      })
      void player.start().catch((e: unknown) => console.error('[mpv]', e))
      win.on('closed', () => player?.close())
      initUpdater(mainWindow)
    } catch (e) {
      const message = e instanceof Error ? e.stack ?? e.message : String(e)
      logStartup(`[startup] ${message}`)
      dialog.showErrorBox('현자', `시작하지 못했습니다.\n${e instanceof Error ? e.message : String(e)}`)
      app.quit()
    }
  })

  app.on('window-all-closed', () => {
    player?.close()
    app.quit()
  })

  app.on('before-quit', () => player?.close())
  // before-quit은 창이 닫히기 전에 오므로, 창이 닫히며 보낸 이어보기 위치까지 받은 뒤 저장한다
  app.on('will-quit', () => flushStoreSync())

  function createWindow(): BrowserWindow {
    const savedWindow = loadWindowState()
    const embedded = process.platform === 'win32'
    const win = new BrowserWindow({
      ...(savedWindow ? savedWindow.bounds : { width: 1280, height: 760 }),
      minWidth: 480,
      minHeight: 320,
      show: false,
      // 숨긴 채로 만든 창도 첫 화면을 그려 둔다
      paintWhenInitiallyHidden: true,
      // mpv가 창 뒤에 그린 영상이 보이도록 Windows에서는 창을 투명하게 만든다
      ...(embedded
        ? { transparent: true, backgroundColor: '#00000000', resizable: true, hasShadow: false }
        : { backgroundColor: '#000000', titleBarOverlay: TITLE_BAR }),
      titleBarStyle: 'hidden',
      // 설치본은 exe에 박힌 아이콘을 쓴다
      icon: app.isPackaged ? undefined : join(__dirname, '../../build/icon.png'),
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        additionalArguments: process.env['VP_USER_DATA'] ? ['--vp-test'] : []
      }
    })

    let revealed = false
    const reveal = (): void => {
      if (revealed || win.isDestroyed()) return
      revealed = true
      if (savedWindow?.maximized) win.maximize()
      win.show()
      if (!embedded) return
      // Windows 투명 창은 입력은 되는데 그린 화면만 안 붙는 경우가 있어, 크기를 1px 바꿨다가 되돌린다
      win.webContents.invalidate()
      if (win.isMaximized() || win.isMinimized()) return
      const bounds = win.getBounds()
      win.setBounds({ ...bounds, width: bounds.width + 1 })
      win.setBounds(bounds)
    }
    // ready-to-show가 오지 않아도 창이 숨은 채로 남지 않게 한다
    win.once('ready-to-show', reveal)
    win.webContents.once('did-finish-load', () => {
      setTimeout(reveal, 400)
    })
    win.webContents.on('did-fail-load', (_e, code, desc) => {
      logStartup(`[load] ${code} ${desc}`)
      reveal()
    })
    let rendererReloaded = false
    win.webContents.on('render-process-gone', (_e, details) => {
      logStartup(`[renderer] ${details.reason}`)
      if (!rendererReloaded && !win.isDestroyed()) {
        rendererReloaded = true
        win.webContents.reload()
      }
      reveal()
    })
    trackWindowState(win)
    // mpv 자식 창이 조작 화면 위로 오면 클릭은 되고 그림만 가려진다
    watchVideoStack(win, logStartup)
    win.on('minimize', lockNow)
    trackFullscreen(win)
    win.on('enter-full-screen', () => {
      // 전체화면에서는 창 가장자리로 크기를 바꾸지 않는다
      win.setResizable(false)
      win.webContents.send(IPC.onFullscreenChange, true)
    })
    win.on('leave-full-screen', () => {
      win.setResizable(true)
      win.webContents.send(IPC.onFullscreenChange, false)
    })
    win.on('maximize', () => win.webContents.send(IPC.onMaximizedChange, true))
    win.on('unmaximize', () => win.webContents.send(IPC.onMaximizedChange, false))
    // 화면을 새로 고치면 이전 재생을 멈춘다
    win.webContents.on('did-start-navigation', (e) => {
      if (e.isMainFrame && !e.isSameDocument) player?.command({ type: 'stop', id: 0 })
    })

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

    ipcMain.handle(IPC.openFolderDialog, async () => {
      const result = await dialog.showOpenDialog(win(), {
        properties: ['openDirectory', 'multiSelections']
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
    ipcMain.handle(IPC.playbackStats, () => player!.stats())
    ipcMain.on(IPC.playerCommand, (_e, cmd: MpvCommand) => player?.command(cmd))
    ipcMain.handle(IPC.thumbnail, (_e, path: string, time: number, accurate?: boolean, token?: string) =>
      getThumbnail(path, time, accurate === true, token)
    )
    ipcMain.handle(IPC.thumbnailRelease, (_e, path: string, time: number, accurate?: boolean, token?: string) => {
      releaseThumbnail(path, time, accurate === true, token)
    })
    ipcMain.handle(IPC.readSubtitle, (_e, path: string) => readSubtitleBytes(path))
    ipcMain.handle(IPC.findSubtitle, (_e, path: string) => findExternalSubtitles(path))
    ipcMain.handle(IPC.extractSubtitle, (_e, path: string, index: number) =>
      extractEmbeddedSubtitle(path, index)
    )
    ipcMain.handle(IPC.getSettings, () => getSettings())
    ipcMain.handle(IPC.setSettings, (_e, patch: Partial<Settings>) => {
      const next = setSettings(patch)
      if ('gpuTranscode' in patch) player?.setHwdec(next.gpuTranscode)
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
    ipcMain.handle(IPC.getBookmarks, (_e, path: string) => getBookmarks(path))
    ipcMain.handle(IPC.addBookmark, (_e, path: string, time: number) => addBookmark(path, time))
    ipcMain.handle(IPC.removeBookmark, (_e, path: string, id: string) => removeBookmark(path, id))
    ipcMain.handle(IPC.updateBookmark, (_e, path: string, id: string, time: number) => updateBookmark(path, id, time))
    ipcMain.handle(IPC.getBookmarksMany, (_e, paths: string[]) => getBookmarksForPaths(paths))
    ipcMain.handle(IPC.getDeckState, () => getDeckState())
    ipcMain.handle(IPC.setDeckState, (_e, state: DeckState) => setDeckState(state))
    ipcMain.handle(IPC.getVideoTags, (_e, path: string) => getTagsForPath(path))
    ipcMain.handle(IPC.setVideoTags, (_e, path: string, tagIds: string[]) => assignVideoTags(path, tagIds))
    ipcMain.handle(IPC.getSeen, (_e, paths: string[]) => getSeen(paths))
    ipcMain.handle(IPC.markSeen, (_e, path: string) => markSeen(path))
    ipcMain.handle(IPC.clearSeen, (_e, paths: string[]) => clearSeen(paths))
    ipcMain.handle(IPC.trashMedia, async (_e, path: string) => {
      await player?.release(path)
      return trashMedia(path)
    })
    ipcMain.handle(IPC.renameMedia, async (_e, path: string, stem: string) => {
      await player?.release(path)
      return renameMedia(path, stem)
    })
    ipcMain.handle(IPC.fileSizes, (_e, paths: string[]) => fileSizes(paths))
    ipcMain.handle(IPC.searchActors, (_e, code: string) => searchActorsByCode(code))
    ipcMain.handle(IPC.showInFolder, (_e, path: string) => shell.showItemInFolder(path))
    ipcMain.handle(IPC.setFullscreen, (_e, value: boolean) => setFullscreen(win(), value))
    ipcMain.handle(IPC.isFullscreen, () => isFullscreen(win()))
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
      rendererLoaded = true
      const files = pendingFiles
      pendingFiles = []
      return files
    })
    ipcMain.handle(IPC.checkForUpdates, () => checkForUpdates())
    ipcMain.handle(IPC.installUpdate, () => installUpdate())

    ipcMain.handle(IPC.minimizeWindow, () => {
      lockNow()
      win().minimize()
    })
    ipcMain.handle(IPC.isMaximized, () => win().isMaximized())
    ipcMain.on(IPC.windowAction, (_e, action: string) => {
      const w = win()
      if (action === 'minimize') w.minimize()
      else if (action === 'maximize') {
        if (w.isMaximized()) w.unmaximize()
        else w.maximize()
      } else if (action === 'close') w.close()
    })
    ipcMain.handle(IPC.lockStatus, () => lockStatus())
    ipcMain.handle(IPC.unlock, async (_e, password: string) => {
      if (!locked) return true
      if (verifyPassword(password)) {
        setLocked(false)
        if (rendererLoaded && pendingFiles.length) {
          mainWindow?.webContents.send(IPC.onOpenFiles, pendingFiles)
          pendingFiles = []
        }
        return true
      }
      await wrongPasswordDelay()
      return false
    })
    ipcMain.handle(IPC.setPassword, async (_e, password: string, current?: string): Promise<PasswordResult> => {
      if (isLockEnabled() && !verifyPassword(current ?? '')) {
        await wrongPasswordDelay()
        return { ok: false, reason: 'wrong' }
      }
      if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) return { ok: false, reason: 'short' }
      savePassword(password)
      return { ok: true }
    })
    ipcMain.handle(IPC.clearPassword, async (_e, current: string): Promise<PasswordResult> => {
      if (!verifyPassword(current)) {
        await wrongPasswordDelay()
        return { ok: false, reason: 'wrong' }
      }
      removePassword()
      return { ok: true }
    })

    ipcMain.handle(IPC.exportBackup, () => exportBackup(win()))
    ipcMain.handle(IPC.importBackup, () => importBackup(win()))
    ipcMain.handle(IPC.openBackupFolder, () => openBackupFolder())
  }
}

function filesFromArgv(argv: string[]): string[] {
  const args = argv.slice(app.isPackaged ? 1 : 2)
  return args
    .filter((a) => !a.startsWith('-'))
    .map((a) => resolve(a))
    .filter((p) => existsSync(p) && statSync(p).isFile() && isMediaPath(p))
}

