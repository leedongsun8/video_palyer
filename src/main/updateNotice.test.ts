import { describe, expect, it } from 'vitest'
import { reduceUpdateStatus } from './updateNotice'

describe('reduceUpdateStatus', () => {
  it('받아 둔 버전과 같으면 준비 완료를 유지한다', () => {
    const downloaded = { state: 'downloaded' as const, version: '0.1.1-beta.2' }
    expect(reduceUpdateStatus(downloaded, '0.1.1-beta.2', { type: 'checking' }).status).toEqual(downloaded)
    expect(reduceUpdateStatus(downloaded, '0.1.1-beta.2', { type: 'available', version: '0.1.1-beta.2' }).status).toEqual(downloaded)
  })

  it('더 새 버전이 나오면 받아 둔 버전을 버린다', () => {
    const next = reduceUpdateStatus(
      { state: 'downloaded', version: '0.1.1-beta.2' },
      '0.1.1-beta.2',
      { type: 'available', version: '0.1.1-beta.3' }
    )
    expect(next).toEqual({ status: { state: 'available', version: '0.1.1-beta.3' }, downloadedVersion: null })
  })

  it('다시 확인하다 실패해도 받아 둔 업데이트는 남긴다', () => {
    const next = reduceUpdateStatus(
      { state: 'downloaded', version: '0.1.1-beta.2' },
      '0.1.1-beta.2',
      { type: 'error', message: 'network' }
    )
    expect(next.status).toEqual({ state: 'downloaded', version: '0.1.1-beta.2' })
  })
})
