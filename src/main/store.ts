import { copyFileSync, existsSync, mkdirSync, promises as fs, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { ResumeEntry, Settings } from '@shared/types'

const DEFAULT_SETTINGS: Settings = {
  volume: 1,
  muted: false,
  language: null,
  playlistOpen: true,
  repeat: 'none',
  shuffle: 'off',
  resumePlayback: true,
  subtitleFontSize: 32,
  updateChannel: null
}

const MAX_RESUME_ENTRIES = 500
const MAX_SEEN_ENTRIES = 50000

/** userData 폴더의 JSON 파일 하나를 읽고, 변경 시 잠시 모았다가 저장한다 */
class JsonFile<T extends object> {
  private data: T
  private timer: NodeJS.Timeout | null = null
  private readonly file: string

  constructor(name: string, defaults: T) {
    this.file = join(app.getPath('userData'), name)
    try {
      this.data = { ...defaults, ...JSON.parse(readFileSync(this.file, 'utf8')) }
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
    this.timer = setTimeout(() => void this.flush(), 500)
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const tmp = this.file + '.tmp'
    await fs.writeFile(tmp, JSON.stringify(this.data), 'utf8')
    await fs.rename(tmp, this.file)
  }
}

let settings: JsonFile<Settings>
let resume: JsonFile<Record<string, ResumeEntry>>
/** 랜덤(안 본 것만)에서 쓰는 본 기록. 경로 → 처음 연 시각 */
let seen: JsonFile<Record<string, number>>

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
}

export function getSettings(): Settings {
  return settings.get()
}

export function setSettings(patch: Partial<Settings>): Settings {
  const next = { ...settings.get(), ...patch }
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

export async function flushStore(): Promise<void> {
  await Promise.all([settings.flush(), resume.flush(), seen.flush()])
}
