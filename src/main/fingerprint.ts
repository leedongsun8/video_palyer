import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'

const CHUNK = 64 * 1024

/**
 * 영상 내용으로 만든 식별자. 파일 크기 + 앞/뒤 64KB의 해시라서
 * 파일을 옮기거나 이름을 바꿔도 같은 값이 나온다. 읽을 수 없으면 null.
 */
export async function computeFingerprint(path: string): Promise<{ fp: string; size: number; mtime: number } | null> {
  let handle: fs.FileHandle | undefined
  try {
    handle = await fs.open(path, 'r')
    const stat = await handle.stat()
    const hash = createHash('sha1')
    const head = Buffer.alloc(Math.min(CHUNK, stat.size))
    const { bytesRead: headRead } = await handle.read(head, 0, head.length, 0)
    hash.update(head.subarray(0, headRead))
    if (stat.size > CHUNK) {
      const tailLen = Math.min(CHUNK, stat.size - CHUNK)
      const tail = Buffer.alloc(tailLen)
      const { bytesRead: tailRead } = await handle.read(tail, 0, tailLen, stat.size - tailLen)
      hash.update(tail.subarray(0, tailRead))
    }
    return { fp: `${stat.size}-${hash.digest('hex').slice(0, 24)}`, size: stat.size, mtime: Math.floor(stat.mtimeMs) }
  } catch {
    return null
  } finally {
    await handle?.close().catch(() => undefined)
  }
}
