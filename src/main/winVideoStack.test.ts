import { describe, expect, it } from 'vitest'
import { stackVideoUnderUi } from './winVideoStack'

describe('stackVideoUnderUi', () => {
  it('Windows가 아니면 창 순서를 건드리지 않는다', async () => {
    if (process.platform === 'win32') return
    const win = { isDestroyed: () => false } as never
    await expect(stackVideoUnderUi(win)).resolves.toBe('skip')
  })
})
