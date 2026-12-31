import { describe, expect, it } from 'vitest'
import { nextUpdateToast } from './updateToast'

describe('nextUpdateToast', () => {
  it('설치 준비가 되면 그 버전 안내를 띄운다', () => {
    expect(nextUpdateToast(null, { state: 'downloaded', version: '0.1.1-beta.2' })).toEqual({
      announced: '0.1.1-beta.2',
      show: '0.1.1-beta.2'
    })
  })

  it('다운로드 중에는 안내를 띄우지 않는다', () => {
    expect(nextUpdateToast(null, { state: 'downloading', percent: 40 })).toEqual({ announced: null, show: null })
    expect(nextUpdateToast(null, { state: 'available', version: '0.1.1-beta.2' })).toEqual({ announced: null, show: null })
  })

  it('같은 버전을 다시 알려 줘도 안내를 다시 띄우지 않는다', () => {
    expect(nextUpdateToast('0.1.1-beta.2', { state: 'downloaded', version: '0.1.1-beta.2' })).toEqual({
      announced: '0.1.1-beta.2',
      show: null
    })
  })

  it('더 새 버전이 준비되면 안내를 다시 띄운다', () => {
    expect(nextUpdateToast('0.1.1-beta.2', { state: 'available', version: '0.1.1-beta.3' })).toEqual({
      announced: '0.1.1-beta.2',
      show: null
    })
    expect(nextUpdateToast('0.1.1-beta.2', { state: 'downloaded', version: '0.1.1-beta.3' })).toEqual({
      announced: '0.1.1-beta.3',
      show: '0.1.1-beta.3'
    })
  })
})
