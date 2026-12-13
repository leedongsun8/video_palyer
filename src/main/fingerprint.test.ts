import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { computeFingerprint } from './fingerprint'

const dir = mkdtempSync(join(tmpdir(), 'sage-fp-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('computeFingerprint', () => {
  it('파일을 옮기거나 이름을 바꿔도 같다', async () => {
    const a = join(dir, 'a.bin')
    writeFileSync(a, Buffer.alloc(300_000, 7))
    const before = await computeFingerprint(a)
    const b = join(dir, 'renamed.bin')
    renameSync(a, b)
    const after = await computeFingerprint(b)
    expect(before?.fp).toBeTruthy()
    expect(after?.fp).toBe(before?.fp)
  })

  it('내용이 다르면 다르다 (끝부분만 달라도)', async () => {
    const x = Buffer.alloc(300_000, 1)
    const y = Buffer.from(x)
    y[y.length - 1] = 9
    writeFileSync(join(dir, 'x.bin'), x)
    writeFileSync(join(dir, 'y.bin'), y)
    expect((await computeFingerprint(join(dir, 'x.bin')))?.fp).not.toBe(
      (await computeFingerprint(join(dir, 'y.bin')))?.fp
    )
  })

  it('작은 파일도, 없는 파일은 null', async () => {
    writeFileSync(join(dir, 'small.bin'), 'hi')
    expect((await computeFingerprint(join(dir, 'small.bin')))?.fp).toMatch(/^2-/)
    expect(await computeFingerprint(join(dir, 'missing.bin'))).toBeNull()
  })
})
