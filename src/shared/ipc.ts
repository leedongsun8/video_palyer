/** main ↔ renderer IPC 채널 이름. 양쪽에서 이 상수만 사용한다. */
export const IPC = {
  openFilesDialog: 'dialog:open-files',
  openSubtitleDialog: 'dialog:open-subtitle',
  expandPaths: 'fs:expand-paths',
  probe: 'media:probe',
  thumbnail: 'media:thumbnail',
  readSubtitle: 'subtitle:read',
  findSubtitle: 'subtitle:find-external',
  extractSubtitle: 'subtitle:extract-embedded',
  getSettings: 'settings:get',
  setSettings: 'settings:set',
  getResume: 'resume:get',
  setResume: 'resume:set',
  clearResume: 'resume:clear',
  getPlaylist: 'playlist:get',
  savePlaylist: 'playlist:save',
  getSeen: 'seen:get',
  markSeen: 'seen:mark',
  clearSeen: 'seen:clear',
  trashMedia: 'fs:trash-media',
  showInFolder: 'fs:show-in-folder',
  setFullscreen: 'window:set-fullscreen',
  isFullscreen: 'window:is-fullscreen',
  setTitle: 'window:set-title',
  startWindowDrag: 'window:drag-start',
  endWindowDrag: 'window:drag-end',
  getVersion: 'app:get-version',
  takePendingFiles: 'app:take-pending-files',
  checkForUpdates: 'update:check',
  installUpdate: 'update:install',
  // main → renderer
  onOpenFiles: 'event:open-files',
  onFullscreenChange: 'event:fullscreen-change',
  onUpdateStatus: 'event:update-status'
} as const

export const MEDIA_SCHEME = 'vp-media'
