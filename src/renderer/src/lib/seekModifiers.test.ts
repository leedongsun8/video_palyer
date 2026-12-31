import { describe, expect, it } from 'vitest'
import {
  formatSeekOsd,
  isRightAltKey,
  isRightCtrlKey,
  noteRightSeekMod,
  seekAlt,
  seekCtrl,
  type RightSeekMods
} from './seekModifiers'

const held = (): RightSeekMods => ({ alt: false, ctrl: false })

describe('오른쪽 한/영·한자를 건너뛰기 보조 키로 본다', () => {
  it('오른쪽 Alt와 한/영을 Alt로 본다', () => {
    expect(isRightAltKey({ code: 'AltRight', key: 'Alt' })).toBe(true)
    expect(isRightAltKey({ code: 'AltRight', key: 'HangulMode' })).toBe(true)
    expect(isRightAltKey({ code: 'Lang1', key: 'HangulMode' })).toBe(true)
    expect(isRightAltKey({ code: 'AltLeft', key: 'Alt' })).toBe(false)
  })

  it('오른쪽 Ctrl과 한자를 Ctrl로 본다', () => {
    expect(isRightCtrlKey({ code: 'ControlRight', key: 'Control' })).toBe(true)
    expect(isRightCtrlKey({ code: 'ControlRight', key: 'HanjaMode' })).toBe(true)
    expect(isRightCtrlKey({ code: 'Lang2', key: 'Hanja' })).toBe(true)
    expect(isRightCtrlKey({ code: 'ControlLeft', key: 'Control' })).toBe(false)
  })

  it('한/영을 누른 채 화살표면 Alt, 떼면 해제', () => {
    const mods = held()
    noteRightSeekMod(mods, { code: 'AltRight', key: 'HangulMode' }, true)
    expect(seekAlt({ altKey: false, code: 'ArrowRight', key: 'ArrowRight' }, mods)).toBe(true)
    noteRightSeekMod(mods, { code: 'AltRight', key: 'HangulMode' }, false)
    expect(seekAlt({ altKey: false, code: 'ArrowRight', key: 'ArrowRight' }, mods)).toBe(false)
  })

  it('한자를 누른 채 화살표면 Ctrl', () => {
    const mods = held()
    noteRightSeekMod(mods, { code: 'ControlRight', key: 'HanjaMode' }, true)
    expect(seekCtrl({ ctrlKey: false, metaKey: false, code: 'ArrowRight', key: 'ArrowRight' }, mods)).toBe(true)
    expect(seekAlt({ altKey: false, code: 'ArrowRight', key: 'ArrowRight' }, mods)).toBe(false)
  })
})

describe('건너뛰기 안내 문구', () => {
  it('방향, 시간, 건너뛴 양을 함께 보여 준다', () => {
    expect(formatSeekOsd(1, '00:12', '+5초')).toBe('▶ 00:12  +5초')
    expect(formatSeekOsd(-1, '01:02', '-30초')).toBe('◀ 01:02  -30초')
    expect(formatSeekOsd(1, '00:10', '1프레임')).toBe('▶ 00:10  1프레임')
  })
})
