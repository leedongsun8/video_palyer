// Windows 설치 파일에 넣을 mpv를 받아 vendor/mpv 에 둔다.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const VERSION = 'v0.42.0'
const NAME = `mpv-${VERSION}-x86_64-pc-windows-msvc.zip`
const URL = `https://github.com/mpv-player/mpv/releases/download/${VERSION}/${NAME}`
const SHA256 = '8dd69cbab079086765fa5d873c09513b2834b85d146c1301718a757e8c0595ef'
const FILES = ['mpv.exe', 'vulkan-1.dll']

const dest = join(import.meta.dirname, '..', 'vendor', 'mpv')
const stamp = join(dest, 'version.txt')

if (existsSync(stamp) && readFileSync(stamp, 'utf8') === SHA256 && FILES.every((f) => existsSync(join(dest, f)))) {
  process.exit(0)
}

const res = await fetch(URL)
if (!res.ok) throw new Error(`mpv download failed: ${res.status}`)
const zip = Buffer.from(await res.arrayBuffer())
const hash = createHash('sha256').update(zip).digest('hex')
if (hash !== SHA256) throw new Error(`mpv checksum mismatch: ${hash}`)

const work = mkdtempSync(join(tmpdir(), 'sage-mpv-'))
try {
  const archive = join(work, NAME)
  writeFileSync(archive, zip)
  if (process.platform === 'win32') {
    execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${archive}' -DestinationPath '${work}' -Force`])
  } else {
    execFileSync('unzip', ['-o', '-q', archive, ...FILES, '-d', work])
  }
  rmSync(dest, { recursive: true, force: true })
  mkdirSync(dest, { recursive: true })
  for (const f of FILES) copyFileSync(join(work, f), join(dest, f))
  writeFileSync(stamp, SHA256)
  console.log(`mpv ${VERSION} ready`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
