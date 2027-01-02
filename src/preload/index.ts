import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC } from '@shared/ipc'
import type { ActorSearchResult } from '@shared/actorSearch'
import type { Bookmark } from '@shared/bookmarks'
import type { DeckState } from '@shared/types'
import type { MpvCommand, MpvState } from '@shared/mpv'
import type {
  BackupResult,
  FilterCatalog,
  LockStatus,
  PasswordResult,
  MediaInfo,
  PlaybackStats,
  ResumeEntry,
  SavedPlaylist,
  Settings,
  RenameResult,
  TrashResult,
  UpdateStatus
} from '@shared/types'

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_e: unknown, value: T): void => cb(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

/** renderer가 사용할 수 있는 기능 전체. renderer는 Node/Electron에 직접 접근하지 않는다. */
const api = {
  /** Windows에서는 mpv 영상이 투명한 화면 뒤에 그려진다 */
  embeddedVideo: process.platform === 'win32',
  testMode: process.argv.includes('--vp-test'),
  playerCommand: (cmd: MpvCommand): void => ipcRenderer.send(IPC.playerCommand, cmd),
  onPlayerState: (cb: (state: MpvState) => void) => subscribe(IPC.onPlayerState, cb),
  openFilesDialog: (): Promise<string[]> => ipcRenderer.invoke(IPC.openFilesDialog),
  openFolderDialog: (): Promise<string[]> => ipcRenderer.invoke(IPC.openFolderDialog),
  openSubtitleDialog: (): Promise<string | null> => ipcRenderer.invoke(IPC.openSubtitleDialog),
  expandPaths: (paths: string[]): Promise<string[]> => ipcRenderer.invoke(IPC.expandPaths, paths),
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),

  probe: (path: string): Promise<MediaInfo> => ipcRenderer.invoke(IPC.probe, path),
  getPlaybackStats: (): Promise<PlaybackStats> => ipcRenderer.invoke(IPC.playbackStats),
  getBookmarks: (path: string): Promise<Bookmark[]> => ipcRenderer.invoke(IPC.getBookmarks, path),
  addBookmark: (path: string, time: number): Promise<Bookmark[]> =>
    ipcRenderer.invoke(IPC.addBookmark, path, time),
  removeBookmark: (path: string, id: string): Promise<Bookmark[]> =>
    ipcRenderer.invoke(IPC.removeBookmark, path, id),
  updateBookmark: (path: string, id: string, time: number): Promise<Bookmark[]> =>
    ipcRenderer.invoke(IPC.updateBookmark, path, id, time),
  getBookmarksMany: (paths: string[]): Promise<Record<string, Bookmark[]>> =>
    ipcRenderer.invoke(IPC.getBookmarksMany, paths),
  getDeckState: (): Promise<DeckState> => ipcRenderer.invoke(IPC.getDeckState),
  setDeckState: (state: DeckState): Promise<void> => ipcRenderer.invoke(IPC.setDeckState, state),
  getThumbnail: (path: string, time: number, accurate = false, token?: string): Promise<Uint8Array | null> =>
    ipcRenderer.invoke(IPC.thumbnail, path, time, accurate, token),
  releaseThumbnail: (path: string, time: number, accurate = false, token?: string): Promise<void> =>
    ipcRenderer.invoke(IPC.thumbnailRelease, path, time, accurate, token),

  readSubtitle: (path: string): Promise<Uint8Array> => ipcRenderer.invoke(IPC.readSubtitle, path),
  findSubtitles: (videoPath: string): Promise<string[]> =>
    ipcRenderer.invoke(IPC.findSubtitle, videoPath),
  extractSubtitle: (path: string, index: number): Promise<string> =>
    ipcRenderer.invoke(IPC.extractSubtitle, path, index),

  getSettings: (): Promise<Settings> => ipcRenderer.invoke(IPC.getSettings),
  setSettings: (patch: Partial<Settings>): Promise<Settings> =>
    ipcRenderer.invoke(IPC.setSettings, patch),

  getResume: (path: string): Promise<ResumeEntry | null> => ipcRenderer.invoke(IPC.getResume, path),
  setResume: (path: string, position: number, duration: number): Promise<void> =>
    ipcRenderer.invoke(IPC.setResume, path, position, duration),
  clearResume: (path: string): Promise<void> => ipcRenderer.invoke(IPC.clearResume, path),

  getPlaylist: (): Promise<SavedPlaylist> => ipcRenderer.invoke(IPC.getPlaylist),
  savePlaylist: (playlist: SavedPlaylist): Promise<void> => ipcRenderer.invoke(IPC.savePlaylist, playlist),

  getFilterCatalog: (): Promise<FilterCatalog> => ipcRenderer.invoke(IPC.getFilterCatalog),
  setFilterCatalog: (catalog: FilterCatalog): Promise<FilterCatalog> =>
    ipcRenderer.invoke(IPC.setFilterCatalog, catalog),
  syncTagsForPaths: (paths: string[]): Promise<{ catalog: FilterCatalog; tagsByPath: Record<string, string[]> }> =>
    ipcRenderer.invoke(IPC.syncTagsForPaths, paths),
  getVideoTags: (path: string): Promise<string[]> => ipcRenderer.invoke(IPC.getVideoTags, path),
  setVideoTags: (path: string, tagIds: string[]): Promise<string[]> =>
    ipcRenderer.invoke(IPC.setVideoTags, path, tagIds),
  getSeen: (paths: string[]): Promise<boolean[]> => ipcRenderer.invoke(IPC.getSeen, paths),
  markSeen: (path: string): Promise<void> => ipcRenderer.invoke(IPC.markSeen, path),
  clearSeen: (paths: string[]): Promise<void> => ipcRenderer.invoke(IPC.clearSeen, paths),

  /** 영상과 같은 이름의 자막까지 휴지통으로 보낸다 */
  trashMedia: (path: string): Promise<TrashResult> => ipcRenderer.invoke(IPC.trashMedia, path),
  renameMedia: (path: string, stem: string): Promise<RenameResult> => ipcRenderer.invoke(IPC.renameMedia, path, stem),
  fileSizes: (paths: string[]): Promise<Record<string, number>> => ipcRenderer.invoke(IPC.fileSizes, paths),
  searchActors: (code: string): Promise<ActorSearchResult> => ipcRenderer.invoke(IPC.searchActors, code),
  showInFolder: (path: string): Promise<void> => ipcRenderer.invoke(IPC.showInFolder, path),

  setFullscreen: (value: boolean): Promise<void> => ipcRenderer.invoke(IPC.setFullscreen, value),
  isFullscreen: (): Promise<boolean> => ipcRenderer.invoke(IPC.isFullscreen),
  setTitle: (title: string): Promise<void> => ipcRenderer.invoke(IPC.setTitle, title),
  startWindowDrag: (screenX: number, screenY: number): void =>
    ipcRenderer.send(IPC.startWindowDrag, screenX, screenY),
  endWindowDrag: (): void => ipcRenderer.send(IPC.endWindowDrag),
  getVersion: (): Promise<string> => ipcRenderer.invoke(IPC.getVersion),
  takePendingFiles: (): Promise<string[]> => ipcRenderer.invoke(IPC.takePendingFiles),

  checkForUpdates: (): Promise<UpdateStatus> => ipcRenderer.invoke(IPC.checkForUpdates),
  installUpdate: (): Promise<void> => ipcRenderer.invoke(IPC.installUpdate),

  minimizeWindow: (): Promise<void> => ipcRenderer.invoke(IPC.minimizeWindow),
  windowAction: (action: 'minimize' | 'maximize' | 'close'): void => ipcRenderer.send(IPC.windowAction, action),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke(IPC.isMaximized),
  onMaximizedChange: (cb: (value: boolean) => void) => subscribe(IPC.onMaximizedChange, cb),
  getLockStatus: (): Promise<LockStatus> => ipcRenderer.invoke(IPC.lockStatus),
  unlock: (password: string): Promise<boolean> => ipcRenderer.invoke(IPC.unlock, password),
  setPassword: (password: string, current?: string): Promise<PasswordResult> =>
    ipcRenderer.invoke(IPC.setPassword, password, current),
  clearPassword: (current: string): Promise<PasswordResult> => ipcRenderer.invoke(IPC.clearPassword, current),

  exportBackup: (): Promise<BackupResult> => ipcRenderer.invoke(IPC.exportBackup),
  importBackup: (): Promise<BackupResult> => ipcRenderer.invoke(IPC.importBackup),
  openBackupFolder: (): Promise<void> => ipcRenderer.invoke(IPC.openBackupFolder),

  onOpenFiles: (cb: (paths: string[]) => void) => subscribe(IPC.onOpenFiles, cb),
  onFullscreenChange: (cb: (value: boolean) => void) => subscribe(IPC.onFullscreenChange, cb),
  onUpdateStatus: (cb: (status: UpdateStatus) => void) => subscribe(IPC.onUpdateStatus, cb),
  onLockChange: (cb: (locked: boolean) => void) => subscribe(IPC.onLockChange, cb)
}

export type PlayerApi = typeof api

contextBridge.exposeInMainWorld('api', api)
