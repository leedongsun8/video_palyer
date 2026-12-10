import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { isMediaPath } from '@shared/formats'

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/**
 * 파일과 폴더가 섞인 목록을 재생 가능한 파일 목록으로 펼친다.
 * 폴더는 하위 폴더까지 모두 포함한다. 이미 방문한 폴더는 다시 들어가지 않는다.
 */
export async function expandPaths(paths: string[]): Promise<string[]> {
  const out: string[] = []
  const seenDirs = new Set<string>()

  const walk = async (p: string): Promise<void> => {
    try {
      const st = await fs.stat(p)
      if (st.isDirectory()) {
        const key = process.platform === 'win32' ? p.toLowerCase() : p
        if (seenDirs.has(key)) return
        seenDirs.add(key)
        const names = (await fs.readdir(p)).sort(collator.compare)
        for (const name of names) await walk(join(p, name))
        return
      }
      if (isMediaPath(p)) out.push(p)
    } catch {
      /* 접근할 수 없는 경로는 건너뛴다 */
    }
  }

  for (const p of paths) await walk(p)
  return out
}
