import { beforeEach, describe, expect, it, vi } from 'vitest'

let data: { salt?: string; hash?: string } = {}
vi.mock('./store', () => ({
  getLockData: () => data,
  setLockData: (d: typeof data) => {
    data = d
  }
}))

import { isLockEnabled, removePassword, savePassword, verifyPassword } from './lock'

describe('lock', () => {
  beforeEach(() => {
    data = {}
  })

  it('설정 전에는 꺼져 있다', () => {
    expect(isLockEnabled()).toBe(false)
    expect(verifyPassword('anything')).toBe(false)
  })

  it('맞는 비밀번호만 통과하고 평문은 저장하지 않는다', () => {
    expect(savePassword('열려라 참깨')).toBe(true)
    expect(isLockEnabled()).toBe(true)
    expect(verifyPassword('열려라 참깨')).toBe(true)
    expect(verifyPassword('열려라')).toBe(false)
    expect(JSON.stringify(data)).not.toContain('참깨')
  })

  it('너무 짧으면 거부', () => {
    expect(savePassword('abc')).toBe(false)
    expect(isLockEnabled()).toBe(false)
  })

  it('해제하면 꺼진다', () => {
    savePassword('abcd')
    removePassword()
    expect(isLockEnabled()).toBe(false)
  })
})
