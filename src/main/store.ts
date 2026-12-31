import { copyFileSync, existsSync, mkdirSync, promises as fs, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { EMPTY_CATALOG, allTagIds, normalizeCatalog } from '@shared/filters'
import type { DeckState, FilterCatalog, ResumeEntry, SavedPlaylist, Settings, VideoTagMap } from '@shared/types'
import { sanitizeBookmarks, type Bookmark } from '@shared/bookmarks'
import { emptyPlaylist, normalizePlaylist } from '@shared/playlist'
import { normalizeSettings } from '@shared/settings'
import { DEFAULT_SEEK_ALT, DEFAULT_SEEK_ARROW, DEFAULT_SEEK_CTRL, DEFAULT_SEEK_SHIFT } from '@shared/seekSteps'

const DEFAULT_SETTINGS: Settings = {
  volume: 1,
  muted: false,
  language: null,
  playlistOpen: true,
  filterOpen: true,
  bookmarksOpen: true,
  filterWidth: 240,
  playlistWidth: 280,
  bookmarksHeight: 120,
  repeat: 'none',
  shuffle: 'off',
  resumePlayback: true,
  gpuTranscode: true,
  subtitleFontSize: 32,
  updateChannel: null,
  bookmarkScope: 'current',
  bookmarkSort: 'time',
  bookmarkRandomIds: [],
  bookmarkCardWidth: 112,
  deckVideo: null,
  deckKey: null,
  seekArrow: DEFAULT_SEEK_ARROW,
  seekShift: DEFAULT_SEEK_SHIFT,
  seekCtrl: DEFAULT_SEEK_CTRL,
  seekAlt: DEFAULT_SEEK_ALT
}

const MAX_RESUME_ENTRIES = 500
const MAX_SEEN_ENTRIES = 50000

/** userData 폴더의 JSON 파일 하나를 읽고, 변경 시 잠시 모았다가 저장한다 */
class JsonFile<T extends object> {
  private data: T
  /** 디스크에 다 쓴 마지막 데이터 */
  private written: T | null = null
  private timer: NodeJS.Timeout | null = null
  private readonly file: string

  constructor(name: string, defaults: T) {
    this.file = join(app.getPath('userData'), name)
    try {
      this.data = { ...defaults, ...JSON.parse(readFileSync(this.file, 'utf8')) }
      this.written = this.data
    } catch {
      this.data = { ...defaults }
    }
  }

  get(): T {
    return this.data
  }

  set(next: T): void {
    this.data = next
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush().catch(() => undefined), 500)
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const data = this.data
    const tmp = this.file + '.tmp'
    await fs.writeFile(tmp, JSON.stringify(data), 'utf8')
    await fs.rename(tmp, this.file)
    this.written = data
  }

  /** 앱이 끝나는 중에는 비동기 쓰기가 끝나기 전에 프로세스가 내려갈 수 있다 */
  flushSync(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.data === this.written) return
    const tmp = this.file + '.sync.tmp'
    writeFileSync(tmp, JSON.stringify(this.data), 'utf8')
    renameSync(tmp, this.file)
    this.written = this.data
  }
}

let settings: JsonFile<Settings>
let resume: JsonFile<Record<string, ResumeEntry>>
/** 랜덤(안 본 것만)에서 쓰는 본 기록. 경로 → 처음 연 시각 */
let seen: JsonFile<Record<string, number>>
let playlist: JsonFile<SavedPlaylist>
let catalog: JsonFile<FilterCatalog>
/** 예전 방식: 영상 경로 → 태그 id. 새 방식으로 옮긴 뒤 비워 간다 */
let videoTags: JsonFile<VideoTagMap>
/** 영상 지문 → 태그 id. 파일을 옮기거나 이름을 바꿔도 태그가 따라간다 */
let tagsByFingerprint: JsonFile<Record<string, string[]>>
/** 경로 → 지문 계산 결과. 크기·수정 시각이 같으면 다시 읽지 않는다 */
let fingerprints: JsonFile<Record<string, FingerprintEntry>>
/** 영상 지문 → 책갈피 목록 */
let bookmarks: JsonFile<Record<string, Bookmark[]>>
let deck: JsonFile<DeckState>
let lock: JsonFile<LockData>

export interface FingerprintEntry {
  fp: string
  size: number
  mtime: number
}

export interface LockData {
  salt?: string
  hash?: string
}

const MAX_FINGERPRINT_ENTRIES = 100000

const FILES = ['settings.json', 'resume.json']
/** 앱 이름이 "Video Player"였던 0.1.x 버전의 데이터 폴더 */
const LEGACY_DIR_NAMES = ['Video Player']

/** 이름을 바꾸면 userData 폴더도 바뀌므로, 처음 실행할 때 예전 설정과 이어보기 기록을 가져온다 */
function migrateLegacyData(): void {
  const dir = app.getPath('userData')
  if (FILES.some((f) => existsSync(join(dir, f)))) return
  for (const name of LEGACY_DIR_NAMES) {
    const legacy = join(app.getPath('appData'), name)
    if (legacy === dir || !FILES.some((f) => existsSync(join(legacy, f)))) continue
    try {
      mkdirSync(dir, { recursive: true })
      for (const f of FILES) {
        if (existsSync(join(legacy, f))) copyFileSync(join(legacy, f), join(dir, f))
      }
    } catch {
      /* 옮기지 못해도 기본값으로 시작하면 된다 */
    }
    return
  }
}

export function initStore(): void {
  migrateLegacyData()
  settings = new JsonFile('settings.json', DEFAULT_SETTINGS)
  resume = new JsonFile('resume.json', {})
  seen = new JsonFile('seen.json', {})
  playlist = new JsonFile<SavedPlaylist>('playlist.json', emptyPlaylist())
  catalog = new JsonFile<FilterCatalog>('filter-catalog.json', EMPTY_CATALOG)
  const normalized = normalizeCatalog(catalog.get())
  if (JSON.stringify(normalized) !== JSON.stringify(catalog.get())) catalog.set(normalized)
  videoTags = new JsonFile<VideoTagMap>('video-tag-ids.json', {})
  tagsByFingerprint = new JsonFile<Record<string, string[]>>('video-tags.json', {})
  fingerprints = new JsonFile<Record<string, FingerprintEntry>>('fingerprints.json', {})
  bookmarks = new JsonFile<Record<string, Bookmark[]>>('bookmarks.json', {})
  deck = new JsonFile<DeckState>('deck.json', { active: false, panels: null, returnIndex: -1 })
  lock = new JsonFile<LockData>('lock.json', {})
}

export function getSettings(): Settings {
  return normalizeSettings(settings.get(), DEFAULT_SETTINGS)
}

export function setSettings(patch: Partial<Settings>): Settings {
  const next = normalizeSettings({ ...settings.get(), ...patch }, DEFAULT_SETTINGS)
  settings.set(next)
  return next
}

/** Windows 경로는 대소문자를 구분하지 않는다 */
const key = (path: string): string => (process.platform === 'win32' ? path.toLowerCase() : path)

export function getResume(path: string): ResumeEntry | null {
  return resume.get()[key(path)] ?? null
}

export function setResume(path: string, entry: Omit<ResumeEntry, 'updatedAt'>): void {
  const all = { ...resume.get(), [key(path)]: { ...entry, updatedAt: Date.now() } }
  const keys = Object.keys(all)
  if (keys.length > MAX_RESUME_ENTRIES) {
    keys
      .sort((a, b) => all[a].updatedAt - all[b].updatedAt)
      .slice(0, keys.length - MAX_RESUME_ENTRIES)
      .forEach((k) => delete all[k])
  }
  resume.set(all)
}

export function clearResume(path: string): void {
  const all = { ...resume.get() }
  delete all[key(path)]
  resume.set(all)
}

export function getSeen(paths: string[]): boolean[] {
  const all = seen.get()
  return paths.map((p) => key(p) in all)
}

export function markSeen(path: string): void {
  const all = { ...seen.get(), [key(path)]: Date.now() }
  const keys = Object.keys(all)
  if (keys.length > MAX_SEEN_ENTRIES) {
    keys
      .sort((a, b) => all[a] - all[b])
      .slice(0, keys.length - MAX_SEEN_ENTRIES)
      .forEach((k) => delete all[k])
  }
  seen.set(all)
}

export function clearSeen(paths: string[]): void {
  const all = { ...seen.get() }
  for (const p of paths) delete all[key(p)]
  seen.set(all)
}

/** 저장된 재생목록. 그사이 지우거나 옮긴 파일은 뺀다 */
export function getPlaylist(): SavedPlaylist {
  return normalizePlaylist(playlist.get(), existsSync)
}

export function savePlaylist(next: SavedPlaylist): void {
  playlist.set(normalizePlaylist(next))
}

export function getFilterCatalog(): FilterCatalog {
  const next = normalizeCatalog(catalog.get())
  if (JSON.stringify(next) !== JSON.stringify(catalog.get())) catalog.set(next)
  return next
}

export function setFilterCatalog(next: FilterCatalog): FilterCatalog {
  const clean = normalizeCatalog(next)
  catalog.set(clean)
  pruneStoredTags(allTagIds(clean))
  return clean
}

/** 카탈로그에 없는 태그 id를 영상 기록에서 뺀다 */
function pruneStoredTags(known: Set<string>): void {
  const pruneMap = (all: Record<string, string[]>): Record<string, string[]> | null => {
    let changed = false
    const next: Record<string, string[]> = {}
    for (const [k, ids] of Object.entries(all)) {
      const kept = [...new Set(ids.filter((id) => known.has(id)))]
      if (kept.length !== ids.length || kept.some((id, i) => id !== ids[i])) changed = true
      if (kept.length) next[k] = kept
      else if (ids.length) changed = true
    }
    return changed ? next : null
  }
  const byPath = pruneMap(videoTags.get())
  if (byPath) videoTags.set(byPath)
  const byFp = pruneMap(tagsByFingerprint.get())
  if (byFp) tagsByFingerprint.set(byFp)
}

export function getVideoTagMap(): VideoTagMap {
  return videoTags.get()
}

export function setVideoTags(path: string, tagIds: string[]): void {
  const all = { ...videoTags.get() }
  const k = key(path)
  if (tagIds.length === 0) delete all[k]
  else all[k] = [...new Set(tagIds)]
  videoTags.set(all)
}

export function hasVideoTags(path: string): boolean {
  return key(path) in videoTags.get()
}

export function getVideoTags(path: string): string[] {
  return videoTags.get()[key(path)] ?? []
}

export function clearVideoTags(path: string): void {
  setVideoTags(path, [])
}

/** 이름을 바꾼 파일의 경로로 이어보기, 시청 기록, 지문 캐시를 옮긴다 */
export function movePathRecords(from: string, to: string): void {
  const oldKey = key(from)
  const newKey = key(to)
  if (oldKey === newKey) return

  const resumeAll = { ...resume.get() }
  if (resumeAll[oldKey]) {
    resumeAll[newKey] = resumeAll[oldKey]
    delete resumeAll[oldKey]
    resume.set(resumeAll)
  }

  const seenAll = { ...seen.get() }
  if (oldKey in seenAll) {
    seenAll[newKey] = seenAll[oldKey]
    delete seenAll[oldKey]
    seen.set(seenAll)
  }

  const tagAll = { ...videoTags.get() }
  if (oldKey in tagAll) {
    tagAll[newKey] = tagAll[oldKey]
    delete tagAll[oldKey]
    videoTags.set(tagAll)
  }

  const fpAll = { ...fingerprints.get() }
  if (fpAll[oldKey]) {
    fpAll[newKey] = fpAll[oldKey]
    delete fpAll[oldKey]
    fingerprints.set(fpAll)
  }
}

export function flushStoreSync(): void {
  for (const file of [settings, resume, seen, playlist, catalog, videoTags, tagsByFingerprint, fingerprints, bookmarks, deck, lock]) {
    try {
      file.flushSync()
    } catch {
      /* 하나를 못 써도 나머지는 저장한다 */
    }
  }
}

export function getTagsByFingerprint(fp: string): string[] | undefined {
  return tagsByFingerprint.get()[fp]
}

export function getAllTagsByFingerprint(): Record<string, string[]> {
  return tagsByFingerprint.get()
}

export function setTagsByFingerprint(fp: string, tagIds: string[]): void {
  const all = { ...tagsByFingerprint.get() }
  if (tagIds.length === 0) delete all[fp]
  else all[fp] = [...new Set(tagIds)]
  tagsByFingerprint.set(all)
}

export function replaceTagsByFingerprint(next: Record<string, string[]>): void {
  tagsByFingerprint.set(next)
}

export function getCachedFingerprint(path: string): FingerprintEntry | undefined {
  return fingerprints.get()[key(path)]
}

export function setCachedFingerprints(entries: Record<string, FingerprintEntry>): void {
  const all = { ...fingerprints.get() }
  for (const [path, entry] of Object.entries(entries)) all[key(path)] = entry
  const keys = Object.keys(all)
  if (keys.length > MAX_FINGERPRINT_ENTRIES) {
    for (const k of keys.slice(0, keys.length - MAX_FINGERPRINT_ENTRIES)) delete all[k]
  }
  fingerprints.set(all)
}

export function getLockData(): LockData {
  return lock.get()
}

export function setLockData(next: LockData): void {
  lock.set(next)
}

export function getBookmarksByFingerprint(fp: string): Bookmark[] {
  return sanitizeBookmarks(bookmarks.get()[fp])
}

export function setBookmarksByFingerprint(fp: string, list: Bookmark[]): void {
  const all = { ...bookmarks.get() }
  if (list.length) all[fp] = list
  else delete all[fp]
  bookmarks.set(all)
}

export function getDeckState(): DeckState {
  return deck.get()
}

export function setDeckState(next: DeckState): void {
  deck.set(next)
}
