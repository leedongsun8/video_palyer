import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { isSubtitlePath } from '@shared/formats'
import type { RepeatMode, Settings, UpdateStatus } from '@shared/types'
import { Controls, SPEEDS } from './components/Controls'
import { HelpDialog } from './components/HelpDialog'
import logo from '../../../build/icon.png'
import { FolderOpenIcon } from './components/Icons'
import { PlaylistPanel, type PlaylistItem } from './components/PlaylistPanel'
import { SubtitleOverlay } from './components/SubtitleOverlay'
import { usePlayer } from './hooks/usePlayer'
import { useSubtitles } from './hooks/useSubtitles'
import { useStagePointer } from './hooks/useStagePointer'
import { useVideoZoom } from './hooks/useVideoZoom'
import { clamp, fileName, formatTime } from './lib/format'
import { I18nProvider, systemLanguage, useT } from './lib/i18n'

const HIDE_CONTROLS_MS = 2500
const SAVE_RESUME_MS = 5000
/** 처음/끝 근처는 이어보기 위치로 저장하지 않는다 */
const RESUME_MARGIN = 10

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null)

  useEffect(() => {
    void window.api.getSettings().then(setSettings)
  }, [])

  if (!settings) return null
  const lang = settings.language ?? systemLanguage()
  return (
    <I18nProvider lang={lang}>
      <PlayerApp settings={{ ...settings, language: lang }} setSettings={setSettings} />
    </I18nProvider>
  )
}

interface PlayerAppProps {
  settings: Settings
  setSettings: (s: Settings) => void
}

let nextId = 0

function PlayerApp({ settings, setSettings }: PlayerAppProps) {
  const t = useT()
  const videoRef = useRef<HTMLVideoElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const [items, setItems] = useState<PlaylistItem[]>([])
  const [currentIndex, setCurrentIndex] = useState(-1)
  const [fullscreen, setFullscreen] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [osd, setOsd] = useState<string | null>(null)
  const [resumeToast, setResumeToast] = useState<number | null>(null)
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({ state: 'idle' })
  const [version, setVersion] = useState('')

  const osdTimer = useRef<number>(0)
  const showOsd = useCallback((text: string) => {
    setOsd(text)
    window.clearTimeout(osdTimer.current)
    osdTimer.current = window.setTimeout(() => setOsd(null), 1400)
  }, [])

  const itemsRef = useRef(items)
  itemsRef.current = items
  const indexRef = useRef(currentIndex)
  indexRef.current = currentIndex
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      setSettings({ ...settingsRef.current, ...patch })
      void window.api.setSettings(patch)
    },
    [setSettings]
  )

  const player = usePlayer(videoRef, {
    onEnded: () => handleEnded(),
    onFallback: () => showOsd(t('switchedMode')),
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
  const playIndex = useCallback(
    async (index: number) => {
      const item = itemsRef.current[index]
      if (!item) return
      saveResumeRef.current()
      setCurrentIndex(index)
      setResumeToast(null)
      const saved = await window.api.getResume(item.path)
      const start =
        saved && saved.position > RESUME_MARGIN && saved.position < saved.duration - RESUME_MARGIN
          ? saved.position
          : 0
      const info = await player.load(item.path, start)
      if (info && start > 0) setResumeToast(start)
    },
    [player]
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
      const added = media.map((path) => ({ id: String(nextId++), path, name: fileName(path) }))
      const startIndex = itemsRef.current.length
      const next = [...itemsRef.current, ...added]
      itemsRef.current = next
      setItems(next)
      if (playFirstAdded || indexRef.current === -1) void playIndex(startIndex)
    },
    [playIndex, subs]
  )

  const openFiles = useCallback(async () => {
    const paths = await window.api.openFilesDialog()
    if (paths.length) await addPaths(paths, true)
  }, [addPaths])

  const openSubtitleFile = useCallback(async () => {
    const path = await window.api.openSubtitleDialog()
    if (path) subs.addFile(path)
  }, [subs])

  const removeItem = useCallback(
    (index: number) => {
      const next = itemsRef.current.filter((_, i) => i !== index)
      itemsRef.current = next
      setItems(next)
      const cur = indexRef.current
      if (index < cur) setCurrentIndex(cur - 1)
      else if (index === cur) {
        saveResumeRef.current()
        player.unload()
        setCurrentIndex(-1)
      }
    },
    [player]
  )

  const clearPlaylist = useCallback(() => {
    saveResumeRef.current()
    player.unload()
    itemsRef.current = []
    setItems([])
    setCurrentIndex(-1)
  }, [player])

  const hasPrev = currentIndex > 0 || (settings.repeat === 'all' && items.length > 1)
  const hasNext =
    (currentIndex >= 0 && currentIndex < items.length - 1) ||
    (settings.repeat === 'all' && items.length > 1)

  const playNext = useCallback(() => {
    const len = itemsRef.current.length
    const cur = indexRef.current
    if (cur < len - 1) void playIndex(cur + 1)
    else if (settingsRef.current.repeat === 'all' && len > 0) void playIndex(0)
  }, [playIndex])

  const playPrev = useCallback(() => {
    const len = itemsRef.current.length
    const cur = indexRef.current
    // 3초 이상 재생했으면 이전 파일 대신 처음으로
    if (player.getTime() > 3) player.seek(0)
    else if (cur > 0) void playIndex(cur - 1)
    else if (settingsRef.current.repeat === 'all' && len > 0) void playIndex(len - 1)
  }, [playIndex, player])

  function handleEnded(): void {
    const info = player.info
    if (info) void window.api.clearResume(info.path)
    if (settingsRef.current.repeat === 'one') void playIndex(indexRef.current)
    else playNext()
  }

  const cycleRepeat = useCallback(() => {
    const order: RepeatMode[] = ['none', 'all', 'one']
    const next = order[(order.indexOf(settingsRef.current.repeat) + 1) % order.length]
    updateSettings({ repeat: next })
  }, [updateSettings])

  // ---------- 볼륨 / 전체화면 ----------
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.volume = settings.volume
    v.muted = settings.muted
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
    void window.api.setFullscreen(!fullscreen)
  }, [fullscreen])

  useEffect(() => {
    void window.api.isFullscreen().then(setFullscreen)
    void window.api.getVersion().then(setVersion)
    const offFs = window.api.onFullscreenChange(setFullscreen)
    const offUpdate = window.api.onUpdateStatus(setUpdateStatus)
    return () => {
      offFs()
      offUpdate()
    }
  }, [])

  // 파일 연결(더블클릭)이나 두 번째 실행에서 넘어온 파일
  const addPathsRef = useRef(addPaths)
  addPathsRef.current = addPaths
  useEffect(() => {
    const off = window.api.onOpenFiles((paths) => void addPathsRef.current(paths, true))
    void window.api.takePendingFiles().then((paths) => {
      if (paths.length) void addPathsRef.current(paths, true)
    })
    return off
  }, [])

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
  const keepControls = player.paused || !player.info || menuOpen || helpOpen
  const showControls = controlsVisible || keepControls

  // ---------- 키보드 ----------
  const keyHandler = (e: KeyboardEvent): void => {
    if (helpOpen) {
      if (e.key === 'Escape' || e.key === 'F1') {
        e.preventDefault()
        setHelpOpen(false)
      }
      return
    }
    const target = e.target as HTMLElement
    if (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range') return
    const ctrl = e.ctrlKey || e.metaKey
    const step = ctrl ? 30 : 5
    let handled = true
    switch (e.key) {
      case ' ':
      case 'k':
      case 'K':
        player.togglePlay()
        break
      case 'ArrowLeft':
        player.seek(player.getTime() - step)
        showOsd(`◀ ${formatTime(Math.max(0, player.getTime() - step))}`)
        break
      case 'ArrowRight':
        player.seek(player.getTime() + step)
        showOsd(`▶ ${formatTime(player.getTime() + step)}`)
        break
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
      case 'Escape':
        if (fullscreen) void window.api.setFullscreen(false)
        else handled = false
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => keyHandlerRef.current(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---------- 화면 확대 / 끌기 ----------
  const zoom = useVideoZoom(stageRef, videoRef, !!player.info?.videoCodec, player.info?.path)
  const showZoom = (scale: number): void => showOsd(t('zoomValue', { value: Math.round(scale * 100) }))
  const zoomBy = (factor: number): void => {
    const before = zoom.zoom.scale
    const after = zoom.zoomCenter(factor).scale
    if (after !== before) showZoom(after)
  }
  const resetZoom = (): void => {
    if (zoom.isZoomed()) showZoom(zoom.reset().scale)
  }

  const stagePointer = useStagePointer({
    onClick: () => {
      if (player.info) player.togglePlay()
    },
    onDoubleClick: toggleFullscreen,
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
    // 조작 막대 위나 Ctrl+휠, 확대할 영상이 없을 때는 볼륨
    if (e.ctrlKey || target.closest('.controls') || !player.info?.videoCodec) {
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
      className={`app${showControls ? '' : ' idle'}${fullscreen ? ' fullscreen' : ''}`}
      onMouseMove={pokeControls}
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
        <div
          ref={stageRef}
          className={`stage${zoom.zoomed ? ' zoomed' : ''}${stagePointer.panning ? ' panning' : ''}`}
          {...stagePointer.handlers}
        >
          <video ref={videoRef} className="video" style={zoom.style} playsInline />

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

          <SubtitleOverlay
            cues={subs.active?.cues ?? null}
            delay={subs.delay}
            visible={subs.visible}
            fontSize={settings.subtitleFontSize}
            raised={showControls}
            getTime={player.getTime}
          />

          {osd && <div className="osd">{osd}</div>}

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

          {updateStatus.state === 'downloaded' && (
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
            updateStatus={updateStatus}
            version={version}
            onPrev={playPrev}
            onNext={playNext}
            onVolume={(v) => changeVolume(v)}
            onToggleMute={toggleMute}
            onToggleFullscreen={toggleFullscreen}
            onTogglePlaylist={() => updateSettings({ playlistOpen: !settings.playlistOpen })}
            onOpenSubtitleFile={() => void openSubtitleFile()}
            onSettings={updateSettings}
            onShowHelp={() => setHelpOpen(true)}
            onCheckUpdates={() => void window.api.checkForUpdates().then(setUpdateStatus)}
            onInstallUpdate={() => void window.api.installUpdate()}
            onMenuOpenChange={setMenuOpen}
          />
        </div>

        {settings.playlistOpen && !fullscreen && (
          <PlaylistPanel
            items={items}
            currentIndex={currentIndex}
            repeat={settings.repeat}
            onPlay={(i) => void playIndex(i)}
            onRemove={removeItem}
            onAdd={() =>
              void window.api.openFilesDialog().then((p) => {
                if (p.length) void addPaths(p, false)
              })
            }
            onClear={clearPlaylist}
            onCycleRepeat={cycleRepeat}
          />
        )}
      </div>

      {dragOver && <div className="drop-overlay">{t('dropHint')}</div>}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
    </div>
  )
}
