import { useCallback, useEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { isSubtitlePath } from '@shared/formats'
import { MIN_STAGE_HEIGHT, MIN_STAGE_WIDTH, clampPanelSize, type PanelKey } from '@shared/panelSize'
import { EMPTY_CATALOG, catalogIsFiltering, groupTags, matchesCatalog, pruneTagIds } from '@shared/filters'
import type { FilterCatalog, LockStatus, RenameResult, RepeatMode, Settings, ShuffleMode, UpdateStatus } from '@shared/types'
import { BookmarksPanel } from './components/BookmarksPanel'
import { Controls, SPEEDS } from './components/Controls'
import { DeleteDialog } from './components/DeleteDialog'
import { FilterPanel } from './components/FilterPanel'
import { HelpDialog } from './components/HelpDialog'
import { LockScreen } from './components/LockScreen'
import { PasswordDialog, type PasswordMode } from './components/PasswordDialog'
import logo from '../../../build/icon.png'
import { FolderOpenIcon } from './components/Icons'
import { PlaylistPanel, type PlaylistItem } from './components/PlaylistPanel'
import { DEFAULT_TAB_ID, playlistName } from '@shared/playlist'
import type { PlaylistTab } from '@shared/types'
import { SubtitleOverlay } from './components/SubtitleOverlay'
import { Menu, MenuItem } from './components/Menu'
import { PanelResizer } from './components/PanelResizer'
import { ActorSearchDialog } from './components/ActorSearchDialog'
import { TagDialog } from './components/TagDialog'
import { VideoTags } from './components/VideoTags'
import { PlaybackInfo } from './components/PlaybackInfo'
import { DeckDialog } from './components/DeckDialog'
import { WindowButtons } from './components/WindowButtons'
import type { Bookmark } from '@shared/bookmarks'
import { findNearbyBookmark } from '@shared/bookmarks'
import { usePlayer } from './hooks/usePlayer'
import { useSubtitles } from './hooks/useSubtitles'
import { useStagePointer } from './hooks/useStagePointer'
import { useVideoZoom } from './hooks/useVideoZoom'
import { useMpvView } from './hooks/useMpvView'
import { useTestPlayer } from './hooks/useTestPlayer'
import { clamp, fileName, formatTime } from './lib/format'
import { numpadSeekPercent } from './lib/numpadSeek'
import { fullscreenEdgePanel } from './lib/fullscreenEdge'
import { formatSeekOsd, noteRightSeekMod, seekAlt, seekCtrl, type RightSeekMods } from './lib/seekModifiers'
import { nameMatchesQuery } from './lib/nameQuery'
import { nextUpdateToast, UPDATE_TOAST_MS } from './lib/updateToast'
import { I18nProvider, systemLanguage, useT } from './lib/i18n'
import { SHUFFLE_ORDER, drawBag, pickShuffle } from './lib/shuffle'

const HIDE_CONTROLS_MS = 2500
const SAVE_RESUME_MS = 5000
/** 처음/끝 근처는 이어보기 위치로 저장하지 않는다 */
const RESUME_MARGIN = 10

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [lock, setLock] = useState<LockStatus | null>(null)
  const [bootError, setBootError] = useState(false)
  /** 한 번이라도 풀렸으면 본체를 띄워 둔다. 이후 다시 잠기면 위에 잠금 화면만 덮는다 */
  const [started, setStarted] = useState(false)

  useEffect(() => {
    void window.api.getSettings().then(setSettings).catch(() => setBootError(true))
    void window.api.getLockStatus().then(setLock).catch(() => setBootError(true))
    return window.api.onLockChange((locked) => setLock((prev) => ({ enabled: prev?.enabled ?? true, locked })))
  }, [])

  const unlocked = !!lock && !lock.locked
  useEffect(() => {
    if (unlocked) setStarted(true)
  }, [unlocked])

  // Windows 창은 투명해서, 설정이 오기 전 빈 화면이면 창이 아예 안 보인다
  if (bootError) return <div className="boot">화면을 열지 못했습니다</div>
  if (!settings || !lock) return <div className="boot">현자</div>
  const lang = settings.language ?? systemLanguage()
  return (
    <I18nProvider lang={lang}>
      {(started || unlocked) && (
        <PlayerApp
          settings={{ ...settings, language: lang }}
          setSettings={setSettings}
          locked={lock.locked}
          lockEnabled={lock.enabled}
          onLockEnabledChange={(enabled) => setLock((prev) => (prev ? { ...prev, enabled } : prev))}
        />
      )}
      {lock.locked && <LockScreen onUnlocked={() => setLock({ ...lock, locked: false })} />}
      {window.api.embeddedVideo && <WindowButtons />}
    </I18nProvider>
  )
}

interface PlayerAppProps {
  settings: Settings
  setSettings: (s: Settings) => void
  locked: boolean
  lockEnabled: boolean
  onLockEnabledChange: (enabled: boolean) => void
}

let nextId = 0

/** Windows 경로는 대소문자를 구분하지 않는다 */
const samePath = (a: string, b: string): boolean =>
  a === b || (a.includes('\\') && a.toLowerCase() === b.toLowerCase())

function PlayerApp({ settings, setSettings, locked, lockEnabled, onLockEnabledChange }: PlayerAppProps) {
  const t = useT()
  const stageRef = useRef<HTMLDivElement>(null)
  const [tabs, setTabs] = useState<PlaylistTab[]>([{ id: DEFAULT_TAB_ID, name: '', paths: [], current: -1 }])
  const [activeTabId, setActiveTabId] = useState(DEFAULT_TAB_ID)
  const [playingTabId, setPlayingTabId] = useState<string | null>(null)
  const [items, setItems] = useState<PlaylistItem[]>([])
  const [currentIndex, setCurrentIndex] = useState(-1)
  /** Enter나 돋보기로 적용한 파일명 검색. 입력 중인 글자는 목록을 바꾸지 않는다 */
  const [nameQuery, setNameQuery] = useState('')
  const nameQueryRef = useRef(nameQuery)
  nameQueryRef.current = nameQuery
  const [fullscreen, setFullscreen] = useState(false)
  const [maximized, setMaximized] = useState(false)
  /** 전체화면에서 화면 끝에 마우스를 대면 잠깐 나오는 창 */
  const [edgePanel, setEdgePanel] = useState<'filter' | 'playlist' | 'bookmarks' | null>(null)
  const edgePanelRef = useRef(edgePanel)
  edgePanelRef.current = edgePanel
  const [controlsVisible, setControlsVisible] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [deckOpen, setDeckOpen] = useState(false)
  const deckOpenRef = useRef(false)
  deckOpenRef.current = deckOpen
  const [deckActive, setDeckActive] = useState(false)
  const deckActiveRef = useRef(false)
  deckActiveRef.current = deckActive
  const [passwordMode, setPasswordMode] = useState<PasswordMode | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [osd, setOsd] = useState<string | null>(null)
  const [resumeToast, setResumeToast] = useState<number | null>(null)
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({ state: 'idle' })
  const [updateToast, setUpdateToast] = useState<string | null>(null)
  const announcedUpdate = useRef<string | null>(null)
  const [version, setVersion] = useState('')
  const [catalog, setCatalog] = useState<FilterCatalog>(EMPTY_CATALOG)
  const [tagTarget, setTagTarget] = useState<{ path: string; name: string } | null>(null)
  const [actorSearchName, setActorSearchName] = useState<string | null>(null)
  const tagTargetRef = useRef(tagTarget)
  tagTargetRef.current = tagTarget
  const [stageMenu, setStageMenu] = useState<{ x: number; y: number } | null>(null)
  /** 영상 경로 → 태그 id */
  const [tagsByPath, setTagsByPath] = useState<Record<string, string[]>>({})

  useEffect(() => {
    const next = nextUpdateToast(announcedUpdate.current, updateStatus)
    announcedUpdate.current = next.announced
    if (updateStatus.state !== 'downloaded') setUpdateToast(null)
    else if (next.show) setUpdateToast(next.show)
  }, [updateStatus])

  useEffect(() => {
    if (!updateToast) return
    const id = window.setTimeout(() => setUpdateToast(null), UPDATE_TOAST_MS)
    return () => window.clearTimeout(id)
  }, [updateToast])

  const osdTimer = useRef<number>(0)
  const showOsd = useCallback((text: string) => {
    setOsd(text)
    window.clearTimeout(osdTimer.current)
    osdTimer.current = window.setTimeout(() => setOsd(null), 1400)
  }, [])

  const itemsRef = useRef(items)
  itemsRef.current = items
  const tabsRef = useRef(tabs)
  tabsRef.current = tabs
  const activeTabIdRef = useRef(activeTabId)
  activeTabIdRef.current = activeTabId
  const playingTabIdRef = useRef(playingTabId)
  playingTabIdRef.current = playingTabId
  const indexRef = useRef(currentIndex)
  const randomBagRef = useRef<{ key: string; queue: number[] } | null>(null)
  indexRef.current = currentIndex
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const catalogRef = useRef(catalog)
  catalogRef.current = catalog
  const tagsByPathRef = useRef(tagsByPath)
  tagsByPathRef.current = tagsByPath

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      setSettings({ ...settingsRef.current, ...patch })
      void window.api.setSettings(patch)
    },
    [setSettings]
  )

  const panelSize = useCallback((key: PanelKey, value: number): number => {
    const s = settingsRef.current
    const available =
      key === 'filter'
        ? window.innerWidth - s.playlistWidth - MIN_STAGE_WIDTH
        : key === 'playlist'
          ? window.innerWidth - s.filterWidth - MIN_STAGE_WIDTH
          : window.innerHeight - 36 - MIN_STAGE_HEIGHT
    return clampPanelSize(key, value, available)
  }, [])

  const resizePanel = useCallback(
    (key: PanelKey, value: number, commit: boolean) => {
      const field = key === 'filter' ? 'filterWidth' : key === 'playlist' ? 'playlistWidth' : 'bookmarksHeight'
      const size = panelSize(key, value)
      if (commit) updateSettings({ [field]: size })
      else setSettings({ ...settingsRef.current, [field]: size })
    },
    [panelSize, updateSettings, setSettings]
  )

  const saveCatalog = useCallback((next: FilterCatalog) => {
    catalogRef.current = next
    setCatalog(next)
    void window.api.setFilterCatalog(next).then((saved) => {
      catalogRef.current = saved
      setCatalog(saved)
      setTagsByPath((prev) => {
        const pruned: Record<string, string[]> = {}
        for (const [path, ids] of Object.entries(prev)) pruned[path] = pruneTagIds(saved, ids)
        tagsByPathRef.current = pruned
        return pruned
      })
    })
  }, [])

  const syncTags = useCallback(async (paths: string[]) => {
    if (paths.length === 0) return
    const synced = await window.api.syncTagsForPaths(paths)
    catalogRef.current = synced.catalog
    setCatalog(synced.catalog)
    setTagsByPath((prev) => ({ ...prev, ...synced.tagsByPath }))
  }, [])

  const toggleTagOnPath = useCallback(async (path: string, tagId: string) => {
    const cur = tagsByPathRef.current[path] ?? []
    const next = cur.includes(tagId) ? cur.filter((id) => id !== tagId) : [...cur, tagId]
    tagsByPathRef.current = { ...tagsByPathRef.current, [path]: next }
    setTagsByPath((prev) => ({ ...prev, [path]: next }))
    const saved = await window.api.setVideoTags(path, next)
    setTagsByPath((prev) => ({ ...prev, [path]: saved }))
  }, [])

  const exportBackup = async (): Promise<void> => {
    const r = await window.api.exportBackup()
    if (r.ok) showOsd(t('backupSaved'))
    else if (!r.canceled) showOsd(t('backupFailed', { message: r.message ?? '' }))
  }

  const importBackup = async (): Promise<void> => {
    if (!window.confirm(t('backupImportConfirm'))) return
    const r = await window.api.importBackup()
    if (!r.ok) {
      if (!r.canceled) showOsd(r.message === 'invalid' ? t('backupInvalid') : t('backupFailed', { message: r.message ?? '' }))
      return
    }
    const paths = itemsRef.current.map((i) => i.path)
    const synced = await window.api.syncTagsForPaths(paths)
    catalogRef.current = synced.catalog
    setCatalog(synced.catalog)
    tagsByPathRef.current = synced.tagsByPath
    setTagsByPath(synced.tagsByPath)
    showOsd(t('backupLoaded', { filters: r.filters ?? 0, videos: r.videos ?? 0 }))
  }

  const onPasswordDone = (mode: PasswordMode): void => {
    setPasswordMode(null)
    onLockEnabledChange(mode !== 'clear')
    showOsd(mode === 'clear' ? t('passwordRemoved') : t('passwordSaved'))
  }

  const itemMatchesFilter = useCallback((path: string) => {
    const cat = catalogRef.current
    return matchesCatalog(tagsByPathRef.current[path] ?? [], cat) && nameMatchesQuery(fileName(path), nameQueryRef.current)
  }, [])

  const player = usePlayer({
    onEnded: () => handleEnded(),
    onError: () => showOsd(t('playError'))
  })

  const notifySubtitle = useCallback(
    (label: string | null) => showOsd(label ? t('subtitleLoaded', { name: label }) : t('subtitleError')),
    [showOsd, t]
  )
  const subs = useSubtitles(player.info, notifySubtitle)

  // ---------- 이어보기 ----------
  const saveResume = useCallback(() => {
    const info = player.info
    if (!info) return
    const pos = player.getTime()
    const dur = player.duration
    if (dur <= 0) return
    if (pos < RESUME_MARGIN || pos > dur - RESUME_MARGIN) void window.api.clearResume(info.path)
    else void window.api.setResume(info.path, pos, dur)
  }, [player])

  const saveResumeRef = useRef(saveResume)
  saveResumeRef.current = saveResume

  useEffect(() => {
    if (player.paused) {
      saveResumeRef.current()
      return
    }
    const id = window.setInterval(() => saveResumeRef.current(), SAVE_RESUME_MS)
    return () => window.clearInterval(id)
  }, [player.paused])

  useEffect(() => {
    const onUnload = (): void => saveResumeRef.current()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [])

  // ---------- 재생목록 ----------
  /** 랜덤 재생 중 "이전"으로 돌아갈 수 있도록 본 순서를 기억한다(항목 id) */
  const historyRef = useRef<string[]>([])

  const setItemsSeen = useCallback((ids: Set<string> | 'all', seen: boolean) => {
    const next = itemsRef.current.map((it) =>
      (ids === 'all' || ids.has(it.id)) && it.seen !== seen ? { ...it, seen } : it
    )
    itemsRef.current = next
    setItems(next)
  }, [])

  const rememberTab = useCallback((nextItems: PlaylistItem[], current = indexRef.current) => {
    const id = activeTabIdRef.current
    const next = tabsRef.current.map((tab) =>
      tab.id === id ? { ...tab, paths: nextItems.map((it) => it.path), current } : tab
    )
    tabsRef.current = next
    setTabs(next)
  }, [])

  const playIndex = useCallback(
    async (index: number, fromHistory = false, autoplay = true) => {
      const item = itemsRef.current[index]
      if (!item) return
      saveResumeRef.current()
      const prev = itemsRef.current[indexRef.current]
      if (!fromHistory && prev && prev.id !== item.id) {
        historyRef.current = [...historyRef.current, prev.id].slice(-200)
      }
      indexRef.current = index
      setCurrentIndex(index)
      setPlayingTabId(activeTabIdRef.current)
      playingTabIdRef.current = activeTabIdRef.current
      rememberTab(itemsRef.current, index)
      setResumeToast(null)
      // 랜덤(안 본 것만)에서는 열기만 해도 본 것으로 친다
      void window.api.markSeen(item.path)
      if (!item.seen) setItemsSeen(new Set([item.id]), true)
      const saved = settingsRef.current.resumePlayback ? await window.api.getResume(item.path) : null
      const start =
        saved && saved.position > RESUME_MARGIN && saved.position < saved.duration - RESUME_MARGIN
          ? saved.position
          : 0
      const info = await player.load(item.path, start, autoplay)
      if (info && start > 0) setResumeToast(start)
    },
    [player, setItemsSeen, rememberTab]
  )
  const playIndexRef = useRef(playIndex)
  playIndexRef.current = playIndex

  /** 랜덤 재생이 켜져 있으면 candidates 중 하나를 골라 재생하고 true를 돌려준다 */
  const playShuffled = useCallback(
    async (candidates: number[]): Promise<boolean> => {
      const mode = settingsRef.current.shuffle
      if (mode === 'off') return false
      const list = itemsRef.current
      const filtered = candidates.filter((i) => itemMatchesFilter(list[i].path))
      const pool = filtered.length ? filtered : candidates
      // 계속 랜덤: 섞은 순서를 한 바퀴 다 돌 때까지 같은 영상이 다시 나오지 않는다
      if (mode === 'random') {
        const key = pool.join(',')
        const prev = randomBagRef.current
        const drawn = drawBag(prev && prev.key === key ? prev.queue : [], pool, indexRef.current)
        if (!drawn) return false
        randomBagRef.current = { key, queue: drawn.bag }
        void playIndex(drawn.next)
        return true
      }
      const pick = pickShuffle(pool, (i) => list[i].seen, indexRef.current, mode)
      if (!pick) return false
      if (pick.restarted) {
        const ids = new Set(candidates.map((i) => list[i].id))
        await window.api.clearSeen(candidates.map((i) => list[i].path))
        setItemsSeen(ids, false)
        showOsd(t('allSeenRestart'))
      }
      void playIndex(pick.index)
      return true
    },
    [playIndex, setItemsSeen, showOsd, t, itemMatchesFilter]
  )

  const addPaths = useCallback(
    async (paths: string[], playFirstAdded: boolean) => {
      const subtitle = paths.find(isSubtitlePath)
      if (subtitle && paths.length === 1) {
        subs.addFile(subtitle)
        return
      }
      const media = await window.api.expandPaths(paths)
      if (media.length === 0) return
      // 이미 목록에 있는 파일은 다시 넣지 않고 그 항목을 쓴다
      const indexOf = (path: string): number =>
        itemsRef.current.findIndex((it) => samePath(it.path, path))
      const fresh = media.filter((path, i) => indexOf(path) < 0 && media.findIndex((p) => samePath(p, path)) === i)
      const seen = await window.api.getSeen(fresh)
      const added = fresh.map((path, i) => ({
        id: String(nextId++),
        path,
        name: fileName(path),
        seen: seen[i] ?? false
      }))
      const next = [...itemsRef.current, ...added]
      itemsRef.current = next
      setItems(next)
      rememberTab(next)
      void syncTags(next.map((it) => it.path))
      if (playFirstAdded || indexRef.current === -1) {
        // 폴더나 여러 파일을 열었으면 랜덤 재생 설정에 따라 그중에서 고른다
        const opened = [...new Set(media.map(indexOf))]
        if (opened.length > 1 && (await playShuffled(opened))) return
        void playIndex(opened[0])
      }
    },
    [playIndex, playShuffled, subs, syncTags, rememberTab]
  )

  const openFiles = useCallback(async () => {
    const paths = await window.api.openFilesDialog()
    if (paths.length) await addPaths(paths, true)
  }, [addPaths])

  const openSubtitleFile = useCallback(async () => {
    const path = await window.api.openSubtitleDialog()
    if (path) subs.addFile(path)
  }, [subs])

  /** 목록에서만 뺀다. 지금 보던 것이었으면 재생을 멈춘다 */
  const removeItem = useCallback(
    (index: number) => {
      const removed = itemsRef.current[index]
      if (!removed) return
      const next = itemsRef.current.filter((_, i) => i !== index)
      itemsRef.current = next
      setItems(next)
      historyRef.current = historyRef.current.filter((id) => id !== removed.id)
      const cur = indexRef.current
      let nextCurrent = cur
      if (index < cur) nextCurrent = cur - 1
      else if (index === cur) {
        saveResumeRef.current()
        player.unload()
        nextCurrent = -1
        setPlayingTabId(null)
        playingTabIdRef.current = null
      }
      indexRef.current = nextCurrent
      setCurrentIndex(nextCurrent)
      rememberTab(next, nextCurrent)
    },
    [player, rememberTab]
  )
  const clearPlaylist = useCallback(() => {
    saveResumeRef.current()
    if (playingTabIdRef.current === activeTabIdRef.current) {
      player.unload()
      setPlayingTabId(null)
      playingTabIdRef.current = null
    }
    itemsRef.current = []
    historyRef.current = []
    setItems([])
    indexRef.current = -1
    setCurrentIndex(-1)
    rememberTab([], -1)
  }, [player, rememberTab])

  const itemsFor = async (paths: string[]): Promise<PlaylistItem[]> => {
    const seen = paths.length ? await window.api.getSeen(paths) : []
    return paths.map((path, i) => ({
      id: String(nextId++),
      path,
      name: fileName(path),
      seen: seen[i] ?? false
    }))
  }

  const showTab = async (id: string): Promise<void> => {
    rememberTab(itemsRef.current, playingTabIdRef.current === activeTabIdRef.current ? indexRef.current : tabsRef.current.find((tab) => tab.id === activeTabIdRef.current)?.current ?? -1)
    const tab = tabsRef.current.find((item) => item.id === id)
    if (!tab) return
    const next = await itemsFor(tab.paths)
    activeTabIdRef.current = id
    setActiveTabId(id)
    itemsRef.current = next
    setItems(next)
    const playing = playingTabIdRef.current === id ? tab.current : -1
    indexRef.current = playing
    setCurrentIndex(playing)
    void syncTags(tab.paths)
  }

  const selectTab = async (id: string): Promise<void> => {
    if (id === activeTabIdRef.current) return
    await showTab(id)
  }

  const playSaved = async (tabId: string, index: number, autoplay = false): Promise<void> => {
    const tab = tabsRef.current.find((item) => item.id === tabId)
    if (!tab?.paths[index]) return
    if (tabId !== activeTabIdRef.current) await showTab(tabId)
    if (itemsRef.current[index]) await playIndexRef.current(index, true, autoplay)
  }
  const playSavedRef = useRef(playSaved)
  playSavedRef.current = playSaved

  const addTab = (): void => {
    rememberTab(itemsRef.current)
    const tab: PlaylistTab = { id: `tab-${Date.now()}`, name: t('playlistTabNew'), paths: [], current: -1 }
    const next = [...tabsRef.current, tab]
    tabsRef.current = next
    setTabs(next)
    void showTab(tab.id)
  }

  const renameTab = (id: string, name: string): void => {
    const nextName = name.trim().slice(0, 40)
    if (!nextName) return
    const next = tabsRef.current.map((tab) => (tab.id === id ? { ...tab, name: nextName } : tab))
    tabsRef.current = next
    setTabs(next)
  }

  const deleteTab = (id: string): void => {
    if (tabsRef.current.length < 2) return
    const tab = tabsRef.current.find((item) => item.id === id)
    if (!tab) return
    if (tab.paths.length && !window.confirm(t('playlistTabDeleteConfirm'))) return
    if (playingTabIdRef.current === id) {
      saveResumeRef.current()
      player.unload()
      setPlayingTabId(null)
      playingTabIdRef.current = null
    }
    const next = tabsRef.current.filter((item) => item.id !== id)
    tabsRef.current = next
    setTabs(next)
    if (activeTabIdRef.current === id) void showTab(next[0].id)
  }

  const visibleIndexes = items
    .map((_, i) => i)
    .filter(
      (i) =>
        matchesCatalog(tagsByPath[items[i].path] ?? [], catalog) && nameMatchesQuery(items[i].name, nameQuery)
    )
  const filtering = catalogIsFiltering(catalog) || nameQuery.trim() !== ''
  const visibleItems = visibleIndexes.map((i) => items[i])
  const visibleCurrent = playingTabId === activeTabId ? visibleIndexes.indexOf(currentIndex) : -1
  const playingTab = tabs.find((tab) => tab.id === playingTabId)
  const playingName = playingTab && playingTab.current >= 0 ? fileName(playingTab.paths[playingTab.current] ?? '') : null
  const shuffleOn = settings.shuffle !== 'off'
  const hasPrev =
    visibleCurrent > 0 || ((settings.repeat === 'all' || shuffleOn) && visibleItems.length > 1)
  const hasNext =
    (visibleCurrent >= 0 && visibleCurrent < visibleItems.length - 1) ||
    ((settings.repeat === 'all' || shuffleOn) && visibleItems.length > 1)

  const visibleIndexesOf = useCallback((list = itemsRef.current) => {
    const all = list.map((_, i) => i)
    const filtered = all.filter((i) => itemMatchesFilter(list[i].path))
    return filtered
  }, [itemMatchesFilter])

  const playNext = useCallback(() => {
    const visible = visibleIndexesOf()
    if (settingsRef.current.shuffle !== 'off') {
      void playShuffled(visible.length ? visible : itemsRef.current.map((_, i) => i))
      return
    }
    if (visible.length === 0) return
    const cur = indexRef.current
    const pos = visible.indexOf(cur)
    if (pos >= 0 && pos < visible.length - 1) void playIndex(visible[pos + 1])
    else if (pos < 0) void playIndex(visible[0])
    else if (settingsRef.current.repeat === 'all') void playIndex(visible[0])
  }, [playIndex, playShuffled, visibleIndexesOf])

  const playPrev = useCallback(() => {
    const visible = visibleIndexesOf()
    const cur = indexRef.current
    // 3초 이상 재생했으면 이전 파일 대신 처음으로
    if (player.getTime() > 3) {
      player.seek(0)
      return
    }
    if (settingsRef.current.shuffle !== 'off') {
      while (historyRef.current.length > 0) {
        const id = historyRef.current[historyRef.current.length - 1]
        historyRef.current = historyRef.current.slice(0, -1)
        const index = itemsRef.current.findIndex((it) => it.id === id)
        if (index >= 0 && (visible.length === 0 || visible.includes(index))) {
          void playIndex(index, true)
          return
        }
      }
    }
    if (visible.length === 0) return
    const pos = visible.indexOf(cur)
    if (pos > 0) void playIndex(visible[pos - 1])
    else if (pos < 0) void playIndex(visible[visible.length - 1])
    else if (settingsRef.current.repeat === 'all') void playIndex(visible[visible.length - 1])
  }, [playIndex, player, visibleIndexesOf])

  function handleEnded(): void {
    const info = player.info
    if (info) void window.api.clearResume(info.path)
    if (deckActiveRef.current && info) {
      // 밑장빼기 영상은 끝나면 처음부터 반복
      void player.load(info.path, 0, true)
      return
    }
    if (settingsRef.current.repeat === 'one') void playIndex(indexRef.current)
    else playNext()
  }

  const cycleRepeat = useCallback(() => {
    const order: RepeatMode[] = ['none', 'all', 'one']
    const next = order[(order.indexOf(settingsRef.current.repeat) + 1) % order.length]
    updateSettings({ repeat: next })
  }, [updateSettings])

  const cycleShuffle = useCallback(() => {
    const next: ShuffleMode =
      SHUFFLE_ORDER[(SHUFFLE_ORDER.indexOf(settingsRef.current.shuffle) + 1) % SHUFFLE_ORDER.length]
    updateSettings({ shuffle: next })
    showOsd(next === 'unseen' ? t('shuffleUnseen') : next === 'random' ? t('shuffleRandom') : t('shuffleOff'))
  }, [updateSettings, showOsd, t])

  // ---------- 파일 삭제(휴지통) ----------
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string
    path: string
    name: string
    subtitleCount: number
  } | null>(null)
  const deleteTargetRef = useRef(deleteTarget)
  deleteTargetRef.current = deleteTarget

  const requestDelete = useCallback(async (index: number) => {
    const item = itemsRef.current[index]
    if (!item) return
    const subtitles = await window.api.findSubtitles(item.path)
    setDeleteTarget({ id: item.id, path: item.path, name: item.name, subtitleCount: subtitles.length })
  }, [])

  const confirmDelete = useCallback(async () => {
    const target = deleteTargetRef.current
    if (!target) return
    deleteTargetRef.current = null
    setDeleteTarget(null)
    let index = itemsRef.current.findIndex((it) => it.id === target.id)
    if (index < 0) return
    const wasCurrent = index === indexRef.current
    if (wasCurrent) {
      // 재생 중인 파일은 잠겨 있으므로 먼저 놓아준다
      saveResumeRef.current()
      player.unload()
    }
    const result = await window.api.trashMedia(target.path)
    index = itemsRef.current.findIndex((it) => it.id === target.id)
    if (!result.ok) {
      showOsd(t('deleteFailed', { message: result.message }))
      if (wasCurrent && index >= 0) void playIndex(index, true)
      return
    }
    showOsd(t('deleted', { name: target.name }))
    if (index < 0) return
    removeItem(index)
    if (!wasCurrent) return
    const list = itemsRef.current
    if (list.length === 0) return
    if (await playShuffled(list.map((_, i) => i))) return
    if (index < list.length) void playIndex(index, true)
    else if (settingsRef.current.repeat === 'all') void playIndex(0, true)
  }, [removeItem, player, playIndex, playShuffled, showOsd, t])

  const renameFile = useCallback(
    async (index: number, stem: string): Promise<RenameResult> => {
      const item = itemsRef.current[index]
      if (!item) return { ok: false, reason: 'missing' }
      const oldPath = item.path
      const wasPlaying = !!player.info?.path && samePath(player.info.path, oldPath)
      const time = wasPlaying ? player.getTime() : 0
      const paused = player.paused
      if (wasPlaying) {
        const dur = player.duration
        if (dur > 0 && time >= RESUME_MARGIN && time <= dur - RESUME_MARGIN) {
          await window.api.setResume(oldPath, time, dur)
        }
        player.unload()
      }
      const result = await window.api.renameMedia(oldPath, stem)
      if (!result.ok) {
        if (result.reason === 'exists') showOsd(t('renameExists'))
        else if (result.reason === 'invalid') showOsd(t('renameInvalid'))
        else showOsd(t('renameFailed'))
        if (wasPlaying) await player.load(oldPath, time, !paused)
        return result
      }
      const nextPath = result.path
      const nextItems = itemsRef.current.map((it) =>
        samePath(it.path, oldPath) ? { ...it, path: nextPath, name: result.name } : it
      )
      itemsRef.current = nextItems
      setItems(nextItems)
      const nextTabs = tabsRef.current.map((tab) => ({
        ...tab,
        paths: tab.paths.map((path) => (samePath(path, oldPath) ? nextPath : path))
      }))
      tabsRef.current = nextTabs
      setTabs(nextTabs)
      setTagsByPath((prev) => {
        const tags = prev[oldPath]
        if (!tags) return prev
        const next = { ...prev, [nextPath]: tags }
        delete next[oldPath]
        return next
      })
      void syncTags([nextPath])
      if (settingsRef.current.deckVideo && samePath(settingsRef.current.deckVideo, oldPath)) {
        updateSettings({ deckVideo: nextPath })
      }
      if (wasPlaying) {
        await player.load(nextPath, time, !paused)
        void window.api.markSeen(nextPath)
      }
      showOsd(t('renamed', { name: result.name }))
      return result
    },
    [player, showOsd, syncTags, t, updateSettings]
  )

  // ---------- 볼륨 / 전체화면 ----------
  useEffect(() => {
    window.api.playerCommand({ type: 'volume', volume: settings.volume, muted: settings.muted })
  }, [settings.volume, settings.muted])

  const changeVolume = useCallback(
    (value: number, show = false) => {
      const volume = clamp(Math.round(value * 100) / 100, 0, 1)
      updateSettings({ volume, muted: false })
      if (show) showOsd(t('volumeValue', { value: Math.round(volume * 100) }))
    },
    [updateSettings, showOsd, t]
  )

  const toggleMute = useCallback(() => {
    const muted = !settingsRef.current.muted
    updateSettings({ muted })
    showOsd(muted ? t('mute') : t('volumeValue', { value: Math.round(settingsRef.current.volume * 100) }))
  }, [updateSettings, showOsd, t])

  const toggleFullscreen = useCallback(() => {
    setEdgePanel(null)
    void window.api.setFullscreen(!fullscreen)
  }, [fullscreen])

  useEffect(() => {
    void window.api.isFullscreen().then(setFullscreen)
    void window.api.getVersion().then(setVersion)
    void window.api.getFilterCatalog().then((c) => {
      catalogRef.current = c
      setCatalog(c)
    })
    const offFs = window.api.onFullscreenChange((v) => {
      setFullscreen(v)
      setEdgePanel(null)
    })
    void window.api.isMaximized().then(setMaximized)
    const offMax = window.api.onMaximizedChange(setMaximized)
    const offUpdate = window.api.onUpdateStatus(setUpdateStatus)
    return () => {
      offFs()
      offMax()
      offUpdate()
    }
  }, [])

  // 지난번 재생목록을 되살린 뒤, 파일 연결(더블클릭)이나 두 번째 실행에서 넘어온 파일을 연다
  const addPathsRef = useRef(addPaths)
  addPathsRef.current = addPaths
  const [restored, setRestored] = useState(false)
  useEffect(() => {
    let cancelled = false
    const off = window.api.onOpenFiles((paths) => void addPathsRef.current(paths, true))
    void (async () => {
      try {
        const saved = await window.api.getPlaylist()
        if (cancelled) return
        tabsRef.current = saved.tabs
        setTabs(saved.tabs)
        setActiveTabId(saved.activeId)
        activeTabIdRef.current = saved.activeId
        const active = saved.tabs.find((tab) => tab.id === saved.activeId) ?? saved.tabs[0]
        const allPaths = [...new Set(saved.tabs.flatMap((tab) => tab.paths))]
        if (active.paths.length && itemsRef.current.length === 0) {
          const seen = await window.api.getSeen(active.paths)
          if (cancelled) return
          const restoredItems = active.paths.map((path, i) => ({
            id: String(nextId++),
            path,
            name: fileName(path),
            seen: seen[i] ?? false
          }))
          itemsRef.current = restoredItems
          setItems(restoredItems)
        }
        if (allPaths.length) {
          try {
            const synced = await window.api.syncTagsForPaths(allPaths)
            if (cancelled) return
            catalogRef.current = synced.catalog
            setCatalog(synced.catalog)
            setTagsByPath((prev) => ({ ...prev, ...synced.tagsByPath }))
          } catch (e) {
            console.error('[tags]', e)
          }
        }
        setRestored(true)
        const pending = await window.api.takePendingFiles()
        if (cancelled) return
        if (pending.length) void addPathsRef.current(pending, true)
        const deck = await window.api.getDeckState()
        if (cancelled) return
        const resumeDeck = deck.active && !!settingsRef.current.deckVideo
        const playing = saved.tabs.find((tab) => tab.id === saved.playingId)
        // 보던 파일은 일시정지 상태로 열어 둔다. 다른 탭을 보고 있었으면 그 탭은 그대로 둔다
        if (!resumeDeck && !pending.length && playing && playing.current >= 0 && indexRef.current === -1) {
          if (playing.id === saved.activeId && itemsRef.current[playing.current])
            void playIndexRef.current(playing.current, true, false)
          else void playSavedRef.current(playing.id, playing.current)
        }
        // 밑장빼기 중에 종료했으면 밑장빼기 영상을 이어서 연다
        if (resumeDeck) {
          deckReturnRef.current = deck.returnIndex
          deckReturnTabRef.current = deck.returnTabId ?? saved.activeId
          void enterDeckRef.current(true, true)
        }
      } catch (e) {
        console.error('[restore]', e)
        if (cancelled) return
        setRestored(true)
        const pending = await window.api.takePendingFiles().catch(() => [])
        if (!cancelled && pending.length) void addPathsRef.current(pending, true)
      }
    })()
    return () => {
      cancelled = true
      off()
    }
  }, [])

  useEffect(() => {
    if (!restored) return
    const next = tabs.map((tab) =>
      tab.id === activeTabId
        ? {
            ...tab,
            paths: items.map((it) => it.path),
            current: playingTabId === tab.id && currentIndex >= 0 ? currentIndex : tab.current
          }
        : tab
    )
    void window.api.savePlaylist({ tabs: next, activeId: activeTabId, playingId: playingTabId })
  }, [restored, items, currentIndex, tabs, activeTabId, playingTabId])

  useEffect(() => {
    void window.api.setTitle(player.info ? `${player.info.name} - ${t('appName')}` : t('appName'))
  }, [player.info, t])

  // ---------- 컨트롤 자동 숨김 ----------
  const hideTimer = useRef<number>(0)
  const pokeControls = useCallback(() => {
    setControlsVisible(true)
    window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setControlsVisible(false), HIDE_CONTROLS_MS)
  }, [])
  /** 전체화면·최대화에서는 실수로 마우스가 움직여도 조작 줄이 나오지 않게 한다 */
  const quietChrome = fullscreen || maximized
  const keepControls = menuOpen || helpOpen || !player.info || (player.paused && !quietChrome)
  const showControls = controlsVisible || keepControls

  useEffect(() => {
    if (!quietChrome) return
    window.clearTimeout(hideTimer.current)
    setControlsVisible(false)
    setEdgePanel(null)
  }, [quietChrome])

  /** 일시정지하고 프레임 단위로 앞/뒤로. 프레임 속도를 모르면 30fps로 본다 */
  const stepFrames = (dir: 1 | -1, frames: number): void => {
    const info = player.info
    if (!info?.videoCodec) return
    if (!player.paused) player.togglePlay()
    const fps = info.fps ?? 30
    // mpv는 지정한 시각 이후의 첫 프레임에 멈추므로 경계보다 조금 앞을 가리킨다
    const frame = Math.round(player.getTime() * fps) + dir * frames
    const to = Math.max(0, frame / fps)
    player.seek(Math.max(0, to - 0.25 / fps))
    const sign = dir < 0 ? '-' : '+'
    const step = frames === 1 ? t('seekStepFrame') : t('seekStepFrames', { sign, frames })
    showOsd(formatSeekOsd(dir, formatTime(to), step))
  }

  const seekByStep = (dir: 1 | -1, step: { amount: number; unit: 'seconds' | 'frames' }): void => {
    if (step.unit === 'frames') {
      stepFrames(dir, step.amount)
      return
    }
    const to = Math.max(0, player.getTime() + dir * step.amount)
    player.seek(to)
    const sign = dir < 0 ? '-' : '+'
    showOsd(formatSeekOsd(dir, formatTime(to), t('seekStepSec', { sign, seconds: step.amount })))
  }

  // ---------- 키보드 ----------
  const keyHandler = (e: KeyboardEvent): void => {
    if (locked || passwordMode) return
    if (tagTargetRef.current) return
    if (deleteTargetRef.current) {
      // 확인 창이 떠 있는 동안 다른 단축키는 막는다(Enter가 전체화면으로 가지 않게)
      e.preventDefault()
      if (e.key === 'Enter') void confirmDelete()
      return
    }
    if (helpOpen) {
      if (e.key === 'F1') {
        e.preventDefault()
        setHelpOpen(false)
      }
      return
    }
    const target = e.target as HTMLElement
    if (
      (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range') ||
      target.tagName === 'TEXTAREA'
    )
      return
    const ctrl = seekCtrl(e, rightSeekMods.current)
    const alt = seekAlt(e, rightSeekMods.current)
    let handled = true
    const percent = !ctrl && !alt && !e.shiftKey ? numpadSeekPercent(e.code) : null
    if (percent !== null) {
      const duration = player.duration
      if (player.info && duration > 0) {
        const to = (duration * percent) / 100
        player.seek(to)
        showOsd(t('seekPercent', { percent, time: formatTime(to) }))
      }
    } else switch (e.key) {
      case ' ':
      case 'k':
      case 'K':
        player.togglePlay()
        break
      case 'ArrowLeft':
      case 'ArrowRight': {
        const dir = e.key === 'ArrowRight' ? 1 : -1
        // 오른쪽 한/영은 Alt, 한자는 Ctrl로 본다. 양은 설정에서 초 또는 프레임
        const saved = settingsRef.current
        const step = alt ? saved.seekAlt : ctrl ? saved.seekCtrl : e.shiftKey ? saved.seekShift : saved.seekArrow
        seekByStep(dir, step)
        break
      }
      case 'ArrowUp':
        changeVolume(settingsRef.current.volume + 0.05, true)
        break
      case 'ArrowDown':
        changeVolume(settingsRef.current.volume - 0.05, true)
        break
      case 'm':
      case 'M':
        toggleMute()
        break
      case 'f':
      case 'F':
      case 'Enter':
        toggleFullscreen()
        break
      case '[':
      case ']': {
        const i = SPEEDS.indexOf(player.rate)
        const base = i === -1 ? SPEEDS.indexOf(1) : i
        const next = SPEEDS[clamp(base + (e.key === ']' ? 1 : -1), 0, SPEEDS.length - 1)]
        player.setRate(next)
        showOsd(t('speedValue', { value: next }))
        break
      }
      case 'b':
      case 'B':
      case 'ㅠ':
        if (player.info) void addBookmarkAt(player.getTime())
        break
      case 'Delete':
        if (indexRef.current >= 0) void requestDelete(indexRef.current)
        break
      case 'Backspace':
        player.setRate(1)
        showOsd(t('speedValue', { value: 1 }))
        break
      case 'PageUp':
        playPrev()
        break
      case 'PageDown':
        playNext()
        break
      case ',':
      case '.': {
        const d = Math.round((subs.delay + (e.key === '.' ? 0.5 : -0.5)) * 10) / 10
        subs.setDelay(d)
        showOsd(t('delayValue', { value: d > 0 ? `+${d.toFixed(1)}` : d.toFixed(1) }))
        break
      }
      case 's':
      case 'S':
        if (!subs.active) {
          handled = false
          break
        }
        subs.setVisible(!subs.visible)
        showOsd(subs.visible ? t('subtitleOff') : t('subtitleOn'))
        break
      case 'l':
      case 'L':
        updateSettings({ playlistOpen: !settingsRef.current.playlistOpen })
        break
      case 'o':
      case 'O':
        if (ctrl) void openFiles()
        else handled = false
        break
      case '+':
      case '=':
        zoomBy(1.25)
        break
      case '-':
        zoomBy(0.8)
        break
      case '0':
        resetZoom()
        break
      case 'F1':
      case '?':
        setHelpOpen(true)
        break
      default:
        handled = false
    }
    if (handled) {
      e.preventDefault()
      pokeControls()
    }
  }
  const keyHandlerRef = useRef(keyHandler)
  keyHandlerRef.current = keyHandler
  const rightSeekMods = useRef<RightSeekMods>({ alt: false, ctrl: false })
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      noteRightSeekMod(rightSeekMods.current, e, e.type === 'keydown')
      if (e.type === 'keydown') keyHandlerRef.current(e)
    }
    const clearRightMods = (): void => {
      rightSeekMods.current.alt = false
      rightSeekMods.current.ctrl = false
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', clearRightMods)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('blur', clearRightMods)
    }
  }, [])

  // ESC: 어떤 창이 떠 있어도(전체화면 포함) 재생을 멈추고 창을 최소화한다
  const minimizeRef = useRef(() => {})
  minimizeRef.current = () => {
    if (!player.paused) player.togglePlay()
    void window.api.minimizeWindow()
  }
  useEffect(() => {
    // ESC 한 번은 잠깐 기다렸다가 최소화, 그 사이 한 번 더 누르면 밑장빼기
    let lastEsc = 0
    let escTimer = 0
    const onEsc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      // 밑장빼기 설정 창이 떠 있으면 그 창이 처리한다
      if (deckOpenRef.current) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat) return
      const now = performance.now()
      if (now - lastEsc < 350) {
        window.clearTimeout(escTimer)
        lastEsc = 0
        deckToggleRef.current()
        return
      }
      lastEsc = now
      window.clearTimeout(escTimer)
      escTimer = window.setTimeout(() => minimizeRef.current(), 350)
    }
    window.addEventListener('keydown', onEsc, true)
    return () => window.removeEventListener('keydown', onEsc, true)
  }, [])

  // 잠기면(최소화 등) 재생을 멈춘다
  useEffect(() => {
    if (!locked) return
    setTagTarget(null)
    setDeleteTarget(null)
    setHelpOpen(false)
    setPasswordMode(null)
    setStageMenu(null)
    if (!player.paused) player.togglePlay()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked])

  // ---------- 화면 확대 / 끌기 ----------
  const zoom = useVideoZoom(stageRef, player.videoSize, !!player.info?.videoCodec, player.info?.path)
  useMpvView(stageRef, player.videoSize, zoom.zoom)
  useTestPlayer(player, settings.volume, zoom.zoom)
  const showZoom = (scale: number): void => showOsd(t('zoomValue', { value: Math.round(scale * 100) }))
  const zoomBy = (factor: number): void => {
    const before = zoom.zoom.scale
    const after = zoom.zoomCenter(factor).scale
    if (after !== before) showZoom(after)
  }
  const resetZoom = (): void => {
    if (zoom.isZoomed()) showZoom(zoom.reset().scale)
  }

  const [tagPeek, setTagPeek] = useState(0)
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])
  const bookmarkPath = player.info?.path ?? null
  useEffect(() => {
    setBookmarks([])
    if (!bookmarkPath) return
    let alive = true
    void window.api.getBookmarks(bookmarkPath).then((list) => alive && setBookmarks(list))
    return () => {
      alive = false
    }
  }, [bookmarkPath])

  const addBookmarkAt = useCallback(
    async (time: number) => {
      if (!bookmarkPath) return
      if (findNearbyBookmark(bookmarks, time)) {
        showOsd(t('bookmarkExists'))
        return
      }
      setBookmarks(await window.api.addBookmark(bookmarkPath, time))
      showOsd(`${t('bookmarkAdded')} ${formatTime(time)}`)
      if (!settingsRef.current.bookmarksOpen) void updateSettings({ bookmarksOpen: true })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookmarkPath, bookmarks, t]
  )
  const removeBookmark = useCallback(
    async (id: string) => {
      if (!bookmarkPath) return
      setBookmarks(await window.api.removeBookmark(bookmarkPath, id))
      showOsd(t('bookmarkRemoved'))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookmarkPath, t]
  )
  const retimeBookmark = useCallback(
    async (path: string, id: string, time: number) => {
      const list = await window.api.updateBookmark(path, id, time)
      const saved = list.find((b) => b.id === id)
      if (path === bookmarkPath) setBookmarks(list)
      else setBookmarkReload((n) => n + 1)
      if (!saved || Math.abs(saved.time - time) > 0.001) showOsd(t('bookmarkExists'))
      else showOsd(`${t('bookmarkMoved')} ${formatTime(saved.time)}`)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bookmarkPath, t]
  )
  const scrubBookmark = useCallback(
    (time: number) => {
      if (!player.isPaused()) player.setPausedTo(true)
      player.seek(time)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [player.isPaused, player.seek, player.setPausedTo]
  )
  const jumpToBookmark = useCallback(
    (time: number) => {
      player.seek(time)
      if (player.isPaused()) player.setPausedTo(false)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [player.seek, player.isPaused, player.setPausedTo]
  )

  const [bookmarkReload, setBookmarkReload] = useState(0)
  /** 다른 영상의 책갈피: 재생목록에 있으면 그 항목을, 없으면 파일을 바로 열고 그 위치부터 재생 */
  const jumpToOtherBookmark = async (path: string, time: number): Promise<void> => {
    const idx = itemsRef.current.findIndex((it) => it.path === path)
    if (idx >= 0) await playIndexRef.current(idx, true, true)
    else await player.load(path, time, true)
    if (idx >= 0) player.seek(time)
  }

  // ---------- 밑장빼기 ----------
  const deckReturnRef = useRef(-1)
  const deckReturnTabRef = useRef<string | null>(null)
  const enterDeck = async (startPaused = false, keepReturn = false): Promise<void> => {
    const video = settingsRef.current.deckVideo
    if (!video) {
      showOsd(t('deckNotSet'))
      minimizeRef.current()
      return
    }
    // 재시작으로 이어갈 때는 돌아갈 영상과, 들어가기 전 패널 상태를 그대로 둔다
    if (!keepReturn && !deckActiveRef.current) {
      const st = settingsRef.current
      deckReturnRef.current = indexRef.current
      deckReturnTabRef.current = playingTabIdRef.current ?? activeTabIdRef.current
      saveResumeRef.current()
      void window.api.setDeckState({
        active: true,
        panels: { filterOpen: st.filterOpen, playlistOpen: st.playlistOpen, bookmarksOpen: st.bookmarksOpen },
        returnIndex: indexRef.current,
        returnTabId: deckReturnTabRef.current
      })
    } else if (deckReturnRef.current < 0) {
      const deck = await window.api.getDeckState()
      deckReturnRef.current = deck.returnIndex
      deckReturnTabRef.current = deck.returnTabId ?? null
    }
    setDeckActive(true)
    deckActiveRef.current = true
    updateSettings({ filterOpen: false, playlistOpen: false, bookmarksOpen: false })
    const saved = await window.api.getResume(video)
    const start =
      saved && saved.position > RESUME_MARGIN && saved.position < saved.duration - RESUME_MARGIN ? saved.position : 0
    indexRef.current = -1
    setCurrentIndex(-1)
    await player.load(video, start, !startPaused)
    showOsd(t('deckOn'))
  }
  const leaveDeck = async (): Promise<void> => {
    const state = await window.api.getDeckState()
    void window.api.setDeckState({ active: false, panels: null, returnIndex: -1, returnTabId: null })
    setDeckActive(false)
    deckActiveRef.current = false
    if (state.panels) updateSettings(state.panels)
    const back = deckReturnRef.current >= 0 ? deckReturnRef.current : state.returnIndex
    const backTab = deckReturnTabRef.current ?? state.returnTabId ?? activeTabIdRef.current
    deckReturnRef.current = -1
    deckReturnTabRef.current = null
    if (back >= 0) void playSavedRef.current(backTab, back, true)
    showOsd(t('deckBack'))
  }
  const toggleDeck = (): void => {
    if (locked) return
    setStageMenu(null)
    setEdgePanel(null)
    if (deckActiveRef.current) void leaveDeck()
    else void enterDeck()
  }
  const deckToggleRef = useRef(toggleDeck)
  deckToggleRef.current = toggleDeck
  const enterDeckRef = useRef(enterDeck)
  enterDeckRef.current = enterDeck

  // 추가 지정 키, 마우스 왼쪽+오른쪽이 겹쳐 눌림
  useEffect(() => {
    const held = { left: false, right: false }
    let chorded = false
    const onKey = (e: KeyboardEvent): void => {
      const code = settingsRef.current.deckKey
      if (!code || e.code !== code || e.repeat || deckOpenRef.current) return
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return
      e.preventDefault()
      deckToggleRef.current()
    }
    const clearHeld = (): void => {
      held.left = false
      held.right = false
      chorded = false
      document.documentElement.dataset.deckChord = ''
    }
    // 마우스는 첫 버튼에만 pointerdown이 오고, 겹쳐 누르는 두 번째 버튼은 mousedown으로 온다
    const onDown = (e: MouseEvent): void => {
      if (e.button === 0) held.left = true
      if (e.button === 2) held.right = true
      const both = (held.left && held.right) || ((e.buttons & 1) !== 0 && (e.buttons & 2) !== 0)
      if (!both || chorded) return
      chorded = true
      document.documentElement.dataset.deckChord = '1'
      e.preventDefault()
      deckToggleRef.current()
    }
    const onUp = (e: MouseEvent): void => {
      if (e.button === 0) held.left = false
      if (e.button === 2) held.right = false
      if (!held.left && !held.right) {
        chorded = false
        // 오른쪽 버튼을 뗄 때 오는 contextmenu까지 막는다
        window.setTimeout(() => {
          if (!held.left && !held.right) document.documentElement.dataset.deckChord = ''
        }, 400)
      }
    }
    const onMenu = (e: Event): void => {
      if (held.left || chorded || document.documentElement.dataset.deckChord === '1') {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown, true)
    window.addEventListener('mouseup', onUp, true)
    window.addEventListener('blur', clearHeld)
    window.addEventListener('contextmenu', onMenu, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('mouseup', onUp, true)
      window.removeEventListener('blur', clearHeld)
      window.removeEventListener('contextmenu', onMenu, true)
    }
  }, [])
  const stagePointer = useStagePointer({
    onClick: () => {
      setTagPeek((n) => n + 1)
      if (fullscreen || maximized) pokeControls()
    },
    onDoubleClick: () => {
      if (player.info) player.togglePlay()
    },
    onMiddleClick: resetZoom,
    canPan: zoom.isZoomed,
    onPan: zoom.pan
  })

  const wheelHandler = (e: WheelEvent): void => {
    const target = e.target as Element
    // 메뉴·대화상자 안에서는 목록 스크롤
    if (target.closest('.menu, .modal')) return
    e.preventDefault()
    const up = e.deltaY < 0
    // 재생 화면: 휠은 음량, Ctrl+휠은 확대. 조작 막대 위와 소리만 있는 파일은 항상 음량
    if (!e.ctrlKey || target.closest('.controls') || !player.info?.videoCodec) {
      changeVolume(settingsRef.current.volume + (up ? 0.05 : -0.05), true)
      return
    }
    const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY
    const factor = Math.min(2, Math.max(0.5, Math.exp(-delta * 0.0015)))
    const before = zoom.zoom.scale
    const after = zoom.zoomAtPoint(factor, e.clientX, e.clientY).scale
    if (after !== before) showZoom(after)
  }
  const wheelHandlerRef = useRef(wheelHandler)
  wheelHandlerRef.current = wheelHandler
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    // React의 onWheel은 passive라 기본 동작(Ctrl+휠 페이지 확대)을 막을 수 없다
    const onWheel = (e: WheelEvent): void => wheelHandlerRef.current(e)
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => stage.removeEventListener('wheel', onWheel)
  }, [])

  // ---------- 드래그 앤 드롭 ----------
  const onDrop = (e: DragEvent): void => {
    e.preventDefault()
    setDragOver(false)
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => window.api.getPathForFile(f))
      .filter(Boolean)
    if (paths.length) void addPaths(paths, true)
  }

  const isAudioOnly = !!player.info && !player.info.videoCodec

  return (
    <div
      className={`app${showControls ? '' : ' idle'}${fullscreen ? ' fullscreen' : ''}${maximized ? ' maximized' : ''}`}
      style={
        {
          '--filter-w': `${settings.filterWidth}px`,
          '--playlist-w': `${settings.playlistWidth}px`,
          '--bookmarks-h': `${settings.bookmarksHeight}px`
        } as CSSProperties
      }
      onMouseMove={() => {
        // 전체화면·최대화에서는 클릭으로 조작 줄이 나온 뒤에만 마우스 이동으로 유지한다
        if (!quietChrome || showControls) pokeControls()
        if (!fullscreen) return
        // 밑장빼기 전체화면에서는 가장자리 팝업을 띄우지 않는다
        if (deckActiveRef.current && edgePanelRef.current) setEdgePanel(null)
      }}
      onPointerDownCapture={(e) => {
        if (!fullscreen || deckActiveRef.current || e.button !== 0) return
        const target = e.target as Element
        const insidePanel = !!target.closest('.filter-slot, .playlist-slot, .bookmarks-slot')
        if (edgePanelRef.current && !insidePanel) setEdgePanel(null)
        if (insidePanel || !showControls) return
        if (target.closest('button, a, input, select, textarea, .menu, .modal')) return
        const at = fullscreenEdgePanel(e.clientX, e.clientY, window.innerWidth, window.innerHeight)
        if (!at) return
        // 가장자리 클릭은 팝업만 연다. 태그·조작 줄·재생 상태는 그대로 둔다
        e.preventDefault()
        e.stopPropagation()
        setEdgePanel(at)
      }}
      onMouseLeave={() => fullscreen && setEdgePanel(null)}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false)
      }}
      onDrop={onDrop}
    >
      <div className="titlebar">
        <span className="titlebar-name">{player.info?.name ?? t('appName')}</span>
      </div>

      <div className="main">
        <div className="workspace-row">
          {(!fullscreen || (!deckActive && edgePanel === 'filter')) && (
            <FilterPanel
              open={fullscreen || settings.filterOpen}
              catalog={catalog}
              onChange={saveCatalog}
              onToggleOpen={() => (fullscreen ? setEdgePanel(null) : updateSettings({ filterOpen: !settingsRef.current.filterOpen }))}
              onMouseLeave={() => fullscreen && setEdgePanel(null)}
              resizer={
                <PanelResizer
                  panel="filter"
                  axis="x"
                  grow={1}
                  size={settings.filterWidth}
                  label={t('resizePanel')}
                  onResize={(v) => resizePanel('filter', v, false)}
                  onCommit={(v) => resizePanel('filter', v, true)}
                />
              }
            />
          )}

          <div
            ref={stageRef}
            className={`stage${zoom.zoomed ? ' zoomed' : ''}${stagePointer.panning ? ' panning' : ''}`}
            {...stagePointer.handlers}
            onContextMenu={(e) => {
              e.preventDefault()
              if (!player.info || (e.target as Element).closest('button, input, .controls, .menu, .modal, .toast')) return
              const x = e.clientX
              const y = e.clientY
              // 오른쪽을 누른 직후 왼쪽이 겹치면 밑장빼기이므로 메뉴를 열지 않는다
              window.setTimeout(() => {
                if (document.documentElement.dataset.deckChord === '1') return
                setStageMenu({ x, y })
              }, 280)
            }}
          >
            <div className="video" />

            {isAudioOnly && (
              <div className="audio-only">
                <div className="audio-only-name">{player.info?.name}</div>
              </div>
            )}

            {!player.info && !player.loading && (
              <div className="empty" onClick={(e) => e.stopPropagation()}>
                <img className="empty-logo" src={logo} alt="" draggable={false} />
                <h1 className="empty-title">{t('appName')}</h1>
                <button className="open-btn" onClick={() => void openFiles()}>
                  <FolderOpenIcon size={26} />
                  {t('openFiles')}
                </button>
                <p className="empty-hint">{t('dropHint')}</p>
                <p className="empty-hint subtle">{t('shortcutsHint')}</p>
              </div>
            )}

            {player.loading && player.info && <div className="spinner" />}

            {player.info && (
              <PlaybackInfo
                mediaKey={player.info.path}
                peek={tagPeek}
                info={player.info}
                audioIndex={player.audioIndex}
                loading={player.loading}
                version={version}
              />
            )}

            {player.info && (
              <VideoTags
                mediaKey={player.info.path}
                peek={tagPeek}
                groups={groupTags(catalog, tagsByPath[player.info.path] ?? [])}
              />
            )}

            <SubtitleOverlay
              cues={subs.active?.cues ?? null}
              delay={subs.delay}
              visible={subs.visible}
              fontSize={settings.subtitleFontSize}
              raised={showControls}
              getTime={player.getTime}
            />

            {osd && <div className={`osd${showControls ? ' raised' : ''}`}>{osd}</div>}

            {resumeToast !== null && (
              <div className="toast" onClick={(e) => e.stopPropagation()}>
                <span>{t('resumed', { time: formatTime(resumeToast) })}</span>
                <button
                  className="text-btn primary"
                  onClick={() => {
                    player.seek(0)
                    setResumeToast(null)
                  }}
                >
                  {t('fromStart')}
                </button>
                <button className="text-btn" onClick={() => setResumeToast(null)}>
                  {t('close')}
                </button>
              </div>
            )}

            {updateToast && updateStatus.state === 'downloaded' && (
              <div className="toast update-toast" onClick={(e) => e.stopPropagation()}>
                <span>{t('updateReady', { version: updateStatus.version })}</span>
                <button className="text-btn primary" onClick={() => void window.api.installUpdate()}>
                  {t('updateInstall')}
                </button>
              </div>
            )}

            <Controls
              player={player}
              subs={subs}
              settings={settings}
              fullscreen={fullscreen}
              hasPrev={hasPrev}
              hasNext={hasNext}
              playlistOpen={settings.playlistOpen}
              filterOpen={settings.filterOpen}
              bookmarksOpen={settings.bookmarksOpen}
              updateStatus={updateStatus}
              version={version}
              onPrev={playPrev}
              onNext={playNext}
              onVolume={(v) => changeVolume(v)}
              onToggleMute={toggleMute}
              onToggleFullscreen={toggleFullscreen}
              onTogglePlaylist={() => updateSettings({ playlistOpen: !settings.playlistOpen })}
              onToggleFilter={() => updateSettings({ filterOpen: !settings.filterOpen })}
              onToggleBookmarks={() => updateSettings({ bookmarksOpen: !settings.bookmarksOpen })}
              onOpenSubtitleFile={() => void openSubtitleFile()}
              onSettings={updateSettings}
              onDeckSetup={() => setDeckOpen(true)}
              onShowHelp={() => setHelpOpen(true)}
              bookmarks={bookmarks.map((b) => b.time)}
              onAddBookmark={(time) => void addBookmarkAt(time)}
              lockEnabled={lockEnabled}
              onPassword={setPasswordMode}
              onExportBackup={() => void exportBackup()}
              onImportBackup={() => void importBackup()}
              onOpenBackupFolder={() => void window.api.openBackupFolder()}
              onCheckUpdates={() => void window.api.checkForUpdates().then(setUpdateStatus)}
              onInstallUpdate={() => void window.api.installUpdate()}
              onMenuOpenChange={setMenuOpen}
            />
          </div>

          {(!fullscreen || (!deckActive && edgePanel === 'playlist')) && (
            <PlaylistPanel
              open={fullscreen || settings.playlistOpen}
              onToggleOpen={() => (fullscreen ? setEdgePanel(null) : updateSettings({ playlistOpen: !settings.playlistOpen }))}
              onMouseLeave={() => fullscreen && setEdgePanel(null)}
              tabs={tabs.map((tab) => ({ id: tab.id, name: playlistName(tab, t('playlist')) }))}
              activeTabId={activeTabId}
              items={visibleItems}
              currentIndex={visibleCurrent}
              hiddenNowPlaying={
                playingTabId && (playingTabId !== activeTabId || (visibleCurrent < 0 && currentIndex >= 0))
                  ? playingName
                  : null
              }
              onSelectTab={(id) => void selectTab(id)}
              onAddTab={addTab}
              onRenameTab={renameTab}
              onDeleteTab={deleteTab}
              searchActive={nameQuery.trim() !== ''}
              onSearch={setNameQuery}
              emptyMessage={
                filtering && items.length > 0 ? t('playlistFilteredEmpty') : undefined
              }
              repeat={settings.repeat}
              shuffle={settings.shuffle}
              resizer={
                <PanelResizer
                  panel="playlist"
                  axis="x"
                  grow={-1}
                  size={settings.playlistWidth}
                  label={t('resizePanel')}
                  onResize={(v) => resizePanel('playlist', v, false)}
                  onCommit={(v) => resizePanel('playlist', v, true)}
                />
              }
              onAddTag={(i) => {
                const item = itemsRef.current[visibleIndexes[i]]
                if (item) setTagTarget({ path: item.path, name: item.name })
              }}
              onPlay={(i) => void playIndex(visibleIndexes[i])}
              onRemove={(i) => removeItem(visibleIndexes[i])}
              onDelete={(i) => void requestDelete(visibleIndexes[i])}
              onShowInFolder={(i) => {
                const item = itemsRef.current[visibleIndexes[i]]
                if (item) void window.api.showInFolder(item.path)
              }}
              onRenameFile={(i, stem) => renameFile(visibleIndexes[i], stem)}
              onCycleShuffle={cycleShuffle}
              onAdd={() =>
                void window.api.openFilesDialog().then((paths) => {
                  if (paths.length) void addPaths(paths, false)
                })
              }
              onAddFolder={() =>
                void window.api.openFolderDialog().then((paths) => {
                  if (paths.length) void addPaths(paths, false)
                })
              }
              onClear={clearPlaylist}
              onCycleRepeat={cycleRepeat}
            />
          )}
        </div>

        {(!fullscreen || (!deckActive && edgePanel === 'bookmarks')) && (
          <BookmarksPanel
            open={fullscreen || settings.bookmarksOpen}
            onToggleOpen={() => (fullscreen ? setEdgePanel(null) : updateSettings({ bookmarksOpen: !settings.bookmarksOpen }))}
            onMouseLeave={() => fullscreen && setEdgePanel(null)}
            path={bookmarkPath}
            bookmarks={bookmarks}
            onJump={jumpToBookmark}
            onRetime={(path, id, time) => void retimeBookmark(path, id, time)}
            onScrub={scrubBookmark}
            fps={player.info?.fps ?? 0}
            duration={player.duration}
            onRemove={(id) => void removeBookmark(id)}
            scope={settings.bookmarkScope}
            onScope={(bookmarkScope) => updateSettings({ bookmarkScope })}
            sort={settings.bookmarkSort}
            randomIds={settings.bookmarkRandomIds}
            cardWidth={settings.bookmarkCardWidth}
            onSort={(bookmarkSort, bookmarkRandomIds) =>
              updateSettings(bookmarkRandomIds ? { bookmarkSort, bookmarkRandomIds } : { bookmarkSort })
            }
            onCardWidth={(bookmarkCardWidth) => updateSettings({ bookmarkCardWidth })}
            paths={items.filter((it) => itemMatchesFilter(it.path)).map((it) => it.path)}
            onJumpOther={(path, time) => void jumpToOtherBookmark(path, time)}
            onRemoveOther={(path, id) =>
              void window.api.removeBookmark(path, id).then(() => setBookmarkReload((n) => n + 1))
            }
            reload={bookmarkReload}
            resizer={
              <PanelResizer
                panel="bookmarks"
                axis="y"
                grow={-1}
                size={settings.bookmarksHeight}
                label={t('resizePanel')}
                onResize={(v) => resizePanel('bookmarks', v, false)}
                onCommit={(v) => resizePanel('bookmarks', v, true)}
              />
            }
          />
        )}
      </div>

      {dragOver && <div className="drop-overlay">{t('dropHint')}</div>}
      {stageMenu && player.info && (
        <Menu
          onClose={() => setStageMenu(null)}
          style={{
            position: 'fixed',
            left: Math.min(stageMenu.x, window.innerWidth - 200),
            right: 'auto',
            top: Math.min(stageMenu.y, window.innerHeight - 160),
            bottom: 'auto'
          }}
        >
          <MenuItem
            className="stage-menu-tag"
            onClick={() => {
              const info = player.info
              setStageMenu(null)
              if (info) setTagTarget({ path: info.path, name: info.name })
            }}
          >
            {t('addTag')}
          </MenuItem>
          <MenuItem
            className="stage-menu-bookmark"
            onClick={() => {
              setStageMenu(null)
              void addBookmarkAt(player.getTime())
            }}
          >
            {t('addBookmark')}
          </MenuItem>
          <MenuItem
            className="stage-menu-actor"
            onClick={() => {
              const info = player.info
              setStageMenu(null)
              if (info) setActorSearchName(info.name)
            }}
          >
            {t('actorSearch')}
          </MenuItem>
        </Menu>
      )}
      {actorSearchName && <ActorSearchDialog name={actorSearchName} onClose={() => setActorSearchName(null)} />}
      {tagTarget && (
        <TagDialog
          name={tagTarget.name}
          catalog={catalog}
          selectedIds={tagsByPath[tagTarget.path] ?? []}
          onToggle={(tagId) => void toggleTagOnPath(tagTarget.path, tagId)}
          onCatalogChange={saveCatalog}
          onClose={() => setTagTarget(null)}
        />
      )}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      {deckOpen && (
        <DeckDialog
          video={settings.deckVideo}
          hotkey={settings.deckKey}
          onChange={(patch) => updateSettings(patch)}
          onClose={() => setDeckOpen(false)}
        />
      )}
      {passwordMode && (
        <PasswordDialog mode={passwordMode} onClose={() => setPasswordMode(null)} onDone={onPasswordDone} />
      )}
      {deleteTarget && (
        <DeleteDialog
          name={deleteTarget.name}
          subtitleCount={deleteTarget.subtitleCount}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  )
}
