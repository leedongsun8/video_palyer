import { existsSync, promises as fs } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileExt, fileStem, normalizeStem, renamedSubtitleName } from '@shared/rename'
import type { RenameResult } from '@shared/types'
import { findExternalSubtitles } from './subtitles'
import { getSettings, movePathRecords, setSettings } from './store'

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

const samePath = (a: string, b: string): boolean =>
  process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b

/** 재생을 막 멈춘 파일은 Windows가 잠시 잠가 두기도 하므로 몇 번 다시 시도한다 */
async function renameWithRetry(from: string, to: string, attempts = 8): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      await fs.rename(from, to)
      return
    } catch (e) {
      if (i >= attempts - 1) throw e
      await sleep(150 * (i + 1))
    }
  }
}

async function renameMaybeCase(from: string, to: string): Promise<void> {
  if (from === to) return
  if (samePath(from, to)) {
    const temp = `${to}.sage-rename`
    await renameWithRetry(from, temp)
    await renameWithRetry(temp, to)
    return
  }
  await renameWithRetry(from, to)
}

/** 확장자는 그대로 두고 영상 이름만 바꾼다. 같은 이름의 자막도 함께 바꾼다 */
export async function renameMedia(path: string, rawStem: string): Promise<RenameResult> {
  if (!existsSync(path)) return { ok: false, reason: 'missing' }
  const ext = fileExt(basename(path))
  const stem = normalizeStem(rawStem, ext)
  if (!stem) return { ok: false, reason: 'invalid' }

  const dir = dirname(path)
  const nextPath = join(dir, stem + ext)
  if (nextPath === path) return { ok: true, path, name: basename(path) }
  if (existsSync(nextPath) && !samePath(nextPath, path)) return { ok: false, reason: 'exists' }

  const oldStem = fileStem(basename(path))
  const subtitles = await findExternalSubtitles(path)
  const moves = subtitles.flatMap((sub) => {
    const name = renamedSubtitleName(oldStem, stem, basename(sub))
    return name ? [{ from: sub, to: join(dir, name) }] : []
  })
  if (moves.some((move) => existsSync(move.to) && !samePath(move.to, move.from))) {
    return { ok: false, reason: 'exists' }
  }

  const done: { from: string; to: string }[] = []
  try {
    await renameMaybeCase(path, nextPath)
    done.push({ from: path, to: nextPath })
    for (const move of moves) {
      if (move.from === move.to) continue
      await renameMaybeCase(move.from, move.to)
      done.push(move)
    }
  } catch (e) {
    for (const move of done.reverse()) {
      try {
        await renameMaybeCase(move.to, move.from)
      } catch {
        /* 되돌리지 못해도 원래 오류를 알린다 */
      }
    }
    return { ok: false, reason: 'failed', message: e instanceof Error ? e.message : String(e) }
  }

  movePathRecords(path, nextPath)
  const deck = getSettings().deckVideo
  if (deck && samePath(deck, path)) setSettings({ deckVideo: nextPath })
  return { ok: true, path: nextPath, name: basename(nextPath) }
}

export async function fileSizes(paths: string[]): Promise<Record<string, number>> {
  const sizes: Record<string, number> = {}
  await Promise.all(
    paths.map(async (path) => {
      try {
        sizes[path] = (await fs.stat(path)).size
      } catch {
        sizes[path] = 0
      }
    })
  )
  return sizes
}
