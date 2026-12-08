import { promises as fs } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { isSubtitlePath } from '@shared/formats'
import { runFfmpeg } from './ffmpeg'

/** 자막 파일은 인코딩(UTF-8/CP949 등) 판별을 위해 바이트 그대로 renderer에 넘긴다 */
export async function readSubtitleBytes(path: string): Promise<Uint8Array> {
  return new Uint8Array(await fs.readFile(path))
}

/**
 * 영상과 같은 폴더에서 이름이 같은 자막을 찾는다.
 * 예: movie.mkv → movie.smi, movie.srt, movie.ko.srt
 */
export async function findExternalSubtitles(videoPath: string): Promise<string[]> {
  const dir = dirname(videoPath)
  const stem = basename(videoPath, extname(videoPath)).toLowerCase()
  let entries: string[]
  try {
    entries = await fs.readdir(dir)
  } catch {
    return []
  }
  const order = ['smi', 'srt', 'ass', 'ssa', 'vtt']
  return entries
    .filter((name) => {
      if (!isSubtitlePath(name)) return false
      const s = basename(name, extname(name)).toLowerCase()
      return s === stem || s.startsWith(stem + '.')
    })
    .sort((a, b) => {
      const ea = order.indexOf(extname(a).slice(1).toLowerCase())
      const eb = order.indexOf(extname(b).slice(1).toLowerCase())
      return ea - eb || a.length - b.length
    })
    .map((name) => join(dir, name))
}

/** MKV 등에 들어 있는 텍스트 자막을 SRT로 추출 */
export function extractEmbeddedSubtitle(path: string, index: number): Promise<string> {
  return runFfmpeg([
    '-hide_banner', '-loglevel', 'error', '-nostdin',
    '-i', path, '-map', `0:s:${index}`, '-c:s', 'srt', '-f', 'srt', 'pipe:1'
  ])
}
