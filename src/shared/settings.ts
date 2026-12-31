import { DEFAULT_SEEK_ALT, DEFAULT_SEEK_ARROW, DEFAULT_SEEK_CTRL, DEFAULT_SEEK_SHIFT, normalizeSeekStep } from './seekSteps'
import type { Language, RepeatMode, Settings, ShuffleMode, UpdateChannel } from './types'

const LANGUAGES: readonly Language[] = ['ko', 'en']
const REPEATS: readonly RepeatMode[] = ['none', 'all', 'one']
const SHUFFLES: readonly ShuffleMode[] = ['off', 'unseen', 'random']
const CHANNELS: readonly UpdateChannel[] = ['stable', 'beta']
const SCOPES = ['current', 'filter'] as const
const SORTS = ['name', 'time', 'random'] as const

const bool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback)

const num = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback

const textOrNull = (value: unknown, fallback: string | null): string | null => {
  if (value === null) return null
  return typeof value === 'string' ? value : fallback
}

/** 저장된 설정이 비었거나 깨져 있어도 화면이 그려질 수 있게 기본값으로 맞춘다 */
export function normalizeSettings(raw: unknown, defaults: Settings): Settings {
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const language = data.language === null || data.language === undefined ? null : oneOf(data.language, LANGUAGES, 'ko')
  const updateChannel =
    data.updateChannel === null || data.updateChannel === undefined ? null : oneOf(data.updateChannel, CHANNELS, defaults.updateChannel ?? 'beta')
  return {
    volume: Math.min(1, Math.max(0, num(data.volume, defaults.volume))),
    muted: bool(data.muted, defaults.muted),
    language: data.language === null || data.language === undefined ? defaults.language : language,
    playlistOpen: bool(data.playlistOpen, defaults.playlistOpen),
    filterOpen: bool(data.filterOpen, defaults.filterOpen),
    bookmarksOpen: bool(data.bookmarksOpen, defaults.bookmarksOpen),
    filterWidth: num(data.filterWidth, defaults.filterWidth),
    playlistWidth: num(data.playlistWidth, defaults.playlistWidth),
    bookmarksHeight: num(data.bookmarksHeight, defaults.bookmarksHeight),
    repeat: oneOf(data.repeat, REPEATS, defaults.repeat),
    shuffle: oneOf(data.shuffle, SHUFFLES, defaults.shuffle),
    resumePlayback: bool(data.resumePlayback, defaults.resumePlayback),
    gpuTranscode: bool(data.gpuTranscode, defaults.gpuTranscode),
    subtitleFontSize: num(data.subtitleFontSize, defaults.subtitleFontSize),
    updateChannel: data.updateChannel === null || data.updateChannel === undefined ? defaults.updateChannel : updateChannel,
    bookmarkScope: oneOf(data.bookmarkScope, SCOPES, defaults.bookmarkScope),
    bookmarkSort: oneOf(data.bookmarkSort, SORTS, defaults.bookmarkSort),
    bookmarkRandomIds: Array.isArray(data.bookmarkRandomIds)
      ? data.bookmarkRandomIds.filter((id): id is string => typeof id === 'string')
      : defaults.bookmarkRandomIds,
    bookmarkCardWidth: num(data.bookmarkCardWidth, defaults.bookmarkCardWidth),
    deckVideo: textOrNull(data.deckVideo, defaults.deckVideo),
    deckKey: textOrNull(data.deckKey, defaults.deckKey),
    seekArrow: normalizeSeekStep(data.seekArrow, defaults.seekArrow ?? DEFAULT_SEEK_ARROW),
    seekShift: normalizeSeekStep(data.seekShift, defaults.seekShift ?? DEFAULT_SEEK_SHIFT),
    seekCtrl: normalizeSeekStep(data.seekCtrl, defaults.seekCtrl ?? DEFAULT_SEEK_CTRL),
    seekAlt: normalizeSeekStep(data.seekAlt, defaults.seekAlt ?? DEFAULT_SEEK_ALT)
  }
}
