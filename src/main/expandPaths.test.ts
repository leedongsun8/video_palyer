import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { expandPaths } from './expandPaths'

let root = ''

afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true })
  root = ''
})

describe('expandPaths', () => {
  it('하위 폴더의 영상까지 모두 모은다', async () => {
    root = mkdtempSync(join(tmpdir(), 'expand-'))
    mkdirSync(join(root, 'a', 'b'), { recursive: true })
    writeFileSync(join(root, 'top.mp4'), '')
    writeFileSync(join(root, 'a', 'mid.mkv'), '')
    writeFileSync(join(root, 'a', 'b', 'deep.avi'), '')
    writeFileSync(join(root, 'a', 'note.txt'), '')
    const files = await expandPaths([root])
    expect(files.map((f) => f.slice(root.length + 1).replaceAll('\\', '/')).sort()).toEqual([
      'a/b/deep.avi',
      'a/mid.mkv',
      'top.mp4'
    ])
  })

  it('파일 경로도 그대로 포함한다', async () => {
    root = mkdtempSync(join(tmpdir(), 'expand-'))
    const file = join(root, 'only.mp4')
    writeFileSync(file, '')
    expect(await expandPaths([file])).toEqual([file])
  })
})
