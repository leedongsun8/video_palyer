import { promises as fs, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { ResumeEntry, Settings } from '@shared/types'

const DEFAULT_SETTINGS: Settings = {
  volume: 1,
  muted: false,
  language: null,
  playlistOpen: true,
  repeat: 'none',
  subtitleFontSize: 32,
  updateChannel: null
}

const MAX_RESUME_ENTRIES = 500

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

export function initStore(): void {
  settings = new JsonFile('settings.json', DEFAULT_SETTINGS)
  resume = new JsonFile('resume.json', {})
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

export async function flushStore(): Promise<void> {
  await Promise.all([settings.flush(), resume.flush()])
}
