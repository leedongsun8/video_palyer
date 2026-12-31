import { useEffect, useRef, useState } from 'react'
import {
  effectiveUpdateChannel,
  type Language,
  type RepeatMode,
  type ShuffleMode,
  type SeekStep,
  type Settings,
  type UpdateChannel,
  type UpdateStatus
} from '@shared/types'
import type { Player } from '../hooks/usePlayer'
import { useSeekPreview } from '../hooks/useSeekPreview'
import { sourceId, type Subtitles } from '../hooks/useSubtitles'
import { formatTime } from '../lib/format'
import { useT, type TFunction } from '../lib/i18n'
import {
  AudioTrackIcon,
  FullscreenIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  BookmarkIcon,
  FilterIcon,
  PlaylistIcon,
  PrevIcon,
  SettingsIcon,
  SpeedIcon,
  SubtitleIcon,
  VolumeIcon
} from './Icons'
import { Menu, MenuDivider, MenuItem } from './Menu'
import type { PasswordMode } from './PasswordDialog'
import { SeekBar } from './SeekBar'

function SeekStepRow({
  label,
  value,
  onChange
}: {
  label: string
  value: SeekStep
  onChange: (step: SeekStep) => void
}) {
  const t = useT()
  return (
    <div className="menu-row seek-step-row">
      <span>{label}</span>
      <input
        type="number"
        min={1}
        max={value.unit === 'frames' ? 999 : 3600}
        value={value.amount}
        aria-label={label}
        onChange={(e) => {
          const amount = Math.round(Number(e.target.value))
          if (!Number.isFinite(amount)) return
          const max = value.unit === 'frames' ? 999 : 3600
          onChange({ ...value, amount: Math.min(max, Math.max(1, amount)) })
        }}
      />
      <div className="segmented">
        <button className={value.unit === 'seconds' ? 'active' : ''} onClick={() => onChange({ ...value, unit: 'seconds' })}>
          {t('seekUnitSeconds')}
        </button>
        <button className={value.unit === 'frames' ? 'active' : ''} onClick={() => onChange({ ...value, unit: 'frames' })}>
          {t('seekUnitFrames')}
        </button>
      </div>
    </div>
  )
}

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3]
const SUBTITLE_SIZES = [24, 28, 32, 40, 48, 56]

type MenuName = 'speed' | 'subtitle' | 'audio' | 'settings' | null

interface Props {
  player: Player
  subs: Subtitles
  settings: Settings
  fullscreen: boolean
  hasPrev: boolean
  hasNext: boolean
  playlistOpen: boolean
  filterOpen: boolean
  bookmarksOpen: boolean
  updateStatus: UpdateStatus
  version: string
  onPrev: () => void
  onNext: () => void
  onVolume: (v: number) => void
  onToggleMute: () => void
  onToggleFullscreen: () => void
  onTogglePlaylist: () => void
  onToggleFilter: () => void
  onToggleBookmarks: () => void
  onOpenSubtitleFile: () => void
  onSettings: (patch: Partial<Settings>) => void
  onShowHelp: () => void
  onDeckSetup: () => void
  bookmarks: number[]
  onAddBookmark: (time: number) => void
  lockEnabled: boolean
  onPassword: (mode: PasswordMode) => void
  onExportBackup: () => void
  onImportBackup: () => void
  onOpenBackupFolder: () => void
  onCheckUpdates: () => void
  onInstallUpdate: () => void
  onMenuOpenChange: (open: boolean) => void
}

export function Controls(props: Props) {
  const { player, subs, settings } = props
  const t = useT()
  const [menu, setMenuState] = useState<MenuName>(null)
  const setMenu = (m: MenuName): void => {
    setMenuState(m)
    props.onMenuOpenChange(m !== null)
  }
  const toggle = (m: MenuName): void => setMenu(menu === m ? null : m)
  const close = (): void => setMenu(null)
  const info = player.info
  const disabled = !info
  const hasVideo = !!info?.videoCodec
  const channel = effectiveUpdateChannel(settings.updateChannel, props.version)
  const preview = useSeekPreview(info?.path ?? null, player.duration, hasVideo)
  const barRef = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)

  useEffect(() => {
    const el = barRef.current
    if (!el) return
    const sync = (): void => setWide(el.clientWidth >= 1100)
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    sync()
    return () => ro.disconnect()
  }, [])

  return (
    <div
      ref={barRef}
      className={`controls${wide ? ' wide' : ''}`}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <SeekBar
        currentTime={player.currentTime}
        duration={player.duration}
        onSeek={player.seek}
        preview={
          hasVideo
            ? {
                url: preview.url,
                aspect: info.width && info.height ? info.width / info.height : 16 / 9,
                request: preview.request
              }
            : undefined
        }
        bookmarks={props.bookmarks}
        onAddBookmark={props.onAddBookmark}
      />
      <div className="controls-row">
        <div className="controls-group controls-transport">
          <button className="icon-btn" title={t('previous')} onClick={props.onPrev} disabled={!props.hasPrev}>
            <PrevIcon />
          </button>
          <button
            className="icon-btn play-btn"
            title={player.paused ? t('play') : t('pause')}
            onClick={player.togglePlay}
            disabled={disabled}
          >
            {player.paused ? <PlayIcon /> : <PauseIcon />}
          </button>
          <button className="icon-btn" title={t('next')} onClick={props.onNext} disabled={!props.hasNext}>
            <NextIcon />
          </button>
          <div className="volume">
            <button
              className="icon-btn"
              title={settings.muted ? t('unmute') : t('mute')}
              onClick={props.onToggleMute}
            >
              <VolumeIcon level={settings.volume} muted={settings.muted} />
            </button>
            <input
              className="volume-slider"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={settings.muted ? 0 : settings.volume}
              aria-label={t('volume')}
              onChange={(e) => props.onVolume(Number(e.target.value))}
              style={{ ['--fill' as string]: `${(settings.muted ? 0 : settings.volume) * 100}%` }}
            />
          </div>
          <span className="time">
            {formatTime(player.currentTime)} <span className="time-sep">/</span>{' '}
            {formatTime(player.duration)}
          </span>
        </div>

        <div className="controls-group controls-tools">
          <div className="menu-anchor">
            <button
              className={`icon-btn${player.rate !== 1 ? ' on' : ''}`}
              title={t('speed')}
              onClick={() => toggle('speed')}
            >
              <SpeedIcon />
              {player.rate !== 1 && <span className="btn-label">{player.rate}x</span>}
            </button>
            {menu === 'speed' && (
              <Menu title={t('speed')} onClose={close}>
                {SPEEDS.map((s) => (
                  <MenuItem
                    key={s}
                    selected={player.rate === s}
                    onClick={() => {
                      player.setRate(s)
                      close()
                    }}
                  >
                    {s === 1 ? '1x (Normal)' : `${s}x`}
                  </MenuItem>
                ))}
              </Menu>
            )}
          </div>

          <div className="menu-anchor">
            <button
              className={`icon-btn${subs.active && subs.visible ? ' on' : ''}`}
              title={t('subtitles')}
              onClick={() => toggle('subtitle')}
              disabled={disabled}
            >
              <SubtitleIcon />
            </button>
            {menu === 'subtitle' && (
              <Menu title={t('subtitles')} onClose={close}>
                <MenuItem
                  selected={!subs.active || !subs.visible}
                  onClick={() => {
                    subs.select(null)
                    close()
                  }}
                >
                  {t('subtitlesOff')}
                </MenuItem>
                {subs.sources.map((s) => (
                  <MenuItem
                    key={sourceId(s)}
                    selected={subs.visible && subs.active?.id === sourceId(s)}
                    disabled={s.kind === 'embedded' && !s.extractable}
                    hint={
                      s.kind === 'embedded'
                        ? s.extractable
                          ? t('subtitleEmbedded')
                          : t('subtitleUnsupported')
                        : undefined
                    }
                    onClick={() => {
                      subs.select(s)
                      close()
                    }}
                  >
                    {s.label}
                  </MenuItem>
                ))}
                <MenuItem
                  onClick={() => {
                    close()
                    props.onOpenSubtitleFile()
                  }}
                >
                  {t('subtitleFromFile')}
                </MenuItem>
                <MenuDivider />
                <div className="menu-row">
                  <span>{t('subtitleDelay')}</span>
                  <div className="stepper">
                    <button onClick={() => subs.setDelay(round1(subs.delay - 0.5))}>−</button>
                    <span>{subs.delay > 0 ? '+' : ''}{subs.delay.toFixed(1)}s</span>
                    <button onClick={() => subs.setDelay(round1(subs.delay + 0.5))}>+</button>
                  </div>
                </div>
                <div className="menu-row">
                  <span>{t('subtitleSize')}</span>
                  <div className="stepper">
                    <button onClick={() => props.onSettings({ subtitleFontSize: stepSize(settings.subtitleFontSize, -1) })}>
                      −
                    </button>
                    <span>{settings.subtitleFontSize}</span>
                    <button onClick={() => props.onSettings({ subtitleFontSize: stepSize(settings.subtitleFontSize, 1) })}>
                      +
                    </button>
                  </div>
                </div>
              </Menu>
            )}
          </div>

          {info && info.audioTracks.length > 1 && (
            <div className="menu-anchor">
              <button className="icon-btn" title={t('audioTrack')} onClick={() => toggle('audio')}>
                <AudioTrackIcon />
              </button>
              {menu === 'audio' && (
                <Menu title={t('audioTrack')} onClose={close}>
                  {info.audioTracks.map((a) => (
                    <MenuItem
                      key={a.index}
                      selected={player.audioIndex === a.index}
                      hint={[a.codec, a.channels ? `${a.channels}ch` : ''].filter(Boolean).join(' ')}
                      onClick={() => {
                        player.selectAudio(a.index)
                        close()
                      }}
                    >
                      {[`#${a.index + 1}`, a.title, a.language?.toUpperCase()].filter(Boolean).join(' · ')}
                    </MenuItem>
                  ))}
                </Menu>
              )}
            </div>
          )}

          <button
            className={`icon-btn${props.filterOpen ? ' on' : ''}`}
            title={t('filters')}
            onClick={props.onToggleFilter}
          >
            <FilterIcon />
          </button>

          <button
            className={`icon-btn${props.playlistOpen ? ' on' : ''}`}
            title={t('playlist')}
            onClick={props.onTogglePlaylist}
          >
            <PlaylistIcon />
          </button>

          <button
            className={`icon-btn${props.bookmarksOpen ? ' on' : ''}`}
            title={t('bookmarks')}
            onClick={props.onToggleBookmarks}
          >
            <BookmarkIcon />
          </button>

          <div className="menu-anchor">
            <button className="icon-btn" title={t('settings')} onClick={() => toggle('settings')}>
              <SettingsIcon />
              {props.updateStatus.state === 'downloaded' && <span className="update-dot" />}
            </button>
            {menu === 'settings' && (
              <Menu title={t('settings')} onClose={close}>
                <div className="menu-row">
                  <span>{t('language')}</span>
                  <div className="segmented">
                    {(['ko', 'en'] as Language[]).map((l) => (
                      <button
                        key={l}
                        className={(settings.language ?? 'ko') === l ? 'active' : ''}
                        onClick={() => props.onSettings({ language: l })}
                      >
                        {l === 'ko' ? '한국어' : 'English'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="menu-row">
                  <span>{t('repeat')}</span>
                  <div className="segmented">
                    {(['none', 'all', 'one'] as RepeatMode[]).map((r) => (
                      <button
                        key={r}
                        className={settings.repeat === r ? 'active' : ''}
                        onClick={() => props.onSettings({ repeat: r })}
                      >
                        {repeatShort(r, t)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="menu-row">
                  <span>{t('shuffle')}</span>
                  <div className="segmented">
                    {(['off', 'unseen', 'random'] as ShuffleMode[]).map((m) => (
                      <button
                        key={m}
                        className={settings.shuffle === m ? 'active' : ''}
                        onClick={() => props.onSettings({ shuffle: m })}
                      >
                        {m === 'unseen'
                          ? t('shuffleShortUnseen')
                          : m === 'random'
                            ? t('shuffleShortRandom')
                            : t('shuffleShortOff')}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="menu-row">
                  <span>{t('resumePlayback')}</span>
                  <div className="segmented">
                    {[true, false].map((on) => (
                      <button
                        key={String(on)}
                        className={settings.resumePlayback === on ? 'active' : ''}
                        onClick={() => props.onSettings({ resumePlayback: on })}
                      >
                        {on ? t('on') : t('off')}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="menu-note">{t('seekSteps')}</div>
                {(
                  [
                    ['seekArrow', 'seekArrow'],
                    ['seekShift', 'seekShift'],
                    ['seekCtrl', 'seekCtrl'],
                    ['seekAlt', 'seekAlt']
                  ] as const
                ).map(([key, label]) => (
                  <SeekStepRow
                    key={key}
                    label={t(label)}
                    value={settings[key]}
                    onChange={(step) => props.onSettings({ [key]: step })}
                  />
                ))}
                <div className="menu-row" title={t('gpuTranscodeHint')}>
                  <span>{t('gpuTranscode')}</span>
                  <div className="segmented">
                    {[true, false].map((on) => (
                      <button
                        key={String(on)}
                        className={settings.gpuTranscode === on ? 'active' : ''}
                        onClick={() => props.onSettings({ gpuTranscode: on })}
                      >
                        {on ? t('on') : t('off')}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="menu-row">
                  <span>{t('deckVideo')}</span>
                  <button className="text-btn" onClick={props.onDeckSetup}>
                    {t('deckSetup')}
                  </button>
                </div>
                <div className="menu-row">
                  <span>{t('updateChannel')}</span>
                  <div className="segmented">
                    {(['stable', 'beta'] as UpdateChannel[]).map((c) => (
                      <button
                        key={c}
                        className={channel === c ? 'active' : ''}
                        onClick={() => props.onSettings({ updateChannel: c })}
                      >
                        {c === 'stable' ? t('channelStable') : t('channelBeta')}
                      </button>
                    ))}
                  </div>
                </div>
                {channel === 'beta' && <div className="menu-note">{t('channelBetaHint')}</div>}
                <MenuDivider />
                {props.lockEnabled ? (
                  <>
                    <MenuItem
                      onClick={() => {
                        close()
                        props.onPassword('change')
                      }}
                    >
                      {t('passwordChange')}
                    </MenuItem>
                    <MenuItem
                      onClick={() => {
                        close()
                        props.onPassword('clear')
                      }}
                    >
                      {t('passwordClear')}
                    </MenuItem>
                  </>
                ) : (
                  <MenuItem
                    onClick={() => {
                      close()
                      props.onPassword('set')
                    }}
                  >
                    {t('passwordSet')}
                  </MenuItem>
                )}
                <MenuItem
                  onClick={() => {
                    close()
                    props.onExportBackup()
                  }}
                >
                  {t('backupExport')}
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    close()
                    props.onImportBackup()
                  }}
                >
                  {t('backupImport')}
                </MenuItem>
                <MenuItem onClick={props.onOpenBackupFolder}>{t('backupFolder')}</MenuItem>
                <MenuDivider />
                <MenuItem
                  onClick={() => {
                    close()
                    props.onShowHelp()
                  }}
                  hint="F1"
                >
                  {t('shortcuts')}
                </MenuItem>
                <MenuItem onClick={props.onCheckUpdates} hint={`v${props.version}`}>
                  {t('checkUpdates')}
                </MenuItem>
                <UpdateLine status={props.updateStatus} onInstall={props.onInstallUpdate} />
              </Menu>
            )}
          </div>

          <button
            className="icon-btn"
            title={props.fullscreen ? t('exitFullscreen') : t('fullscreen')}
            onClick={props.onToggleFullscreen}
          >
            <FullscreenIcon active={props.fullscreen} />
          </button>
        </div>
      </div>
    </div>
  )
}

function UpdateLine({ status, onInstall }: { status: UpdateStatus; onInstall: () => void }) {
  const t = useT()
  const text = updateText(status, t)
  if (!text) return null
  return (
    <div className="menu-note">
      {text}
      {status.state === 'downloaded' && (
        <button className="text-btn primary" onClick={onInstall}>
          {t('updateInstall')}
        </button>
      )}
    </div>
  )
}

export function updateText(status: UpdateStatus, t: TFunction): string | null {
  switch (status.state) {
    case 'checking':
      return t('updateChecking')
    case 'available':
      return t('updateAvailable', { version: status.version })
    case 'not-available':
      return t('updateNone')
    case 'downloading':
      return t('updateDownloading', { percent: Math.round(status.percent) })
    case 'downloaded':
      return t('updateReady', { version: status.version })
    case 'error':
      return t('updateError')
    case 'disabled':
      return t('updateDisabled')
    default:
      return null
  }
}

function repeatShort(r: RepeatMode, t: TFunction): string {
  return r === 'all' ? t('repeatAll') : r === 'one' ? t('repeatOne') : t('repeatNone')
}

function round1(v: number): number {
  return Math.round(v * 10) / 10
}

function stepSize(current: number, dir: 1 | -1): number {
  const i = SUBTITLE_SIZES.findIndex((s) => s >= current)
  const idx = (i === -1 ? SUBTITLE_SIZES.length - 1 : i) + dir
  return SUBTITLE_SIZES[Math.min(SUBTITLE_SIZES.length - 1, Math.max(0, idx))]
}
