/** 오른쪽 Alt/Ctrl. 한글 키보드에서는 오른쪽 Alt가 한/영, 오른쪽 Ctrl이 한자로 들어온다 */
export interface RightSeekMods {
  alt: boolean
  ctrl: boolean
}

export function isRightAltKey(e: Pick<KeyboardEvent, 'code' | 'key'>): boolean {
  return e.code === 'AltRight' || e.code === 'Lang1' || e.key === 'HangulMode'
}

export function isRightCtrlKey(e: Pick<KeyboardEvent, 'code' | 'key'>): boolean {
  return e.code === 'ControlRight' || e.code === 'Lang2' || e.key === 'HanjaMode' || e.key === 'Hanja'
}

export function noteRightSeekMod(held: RightSeekMods, e: Pick<KeyboardEvent, 'code' | 'key'>, down: boolean): void {
  if (isRightAltKey(e)) held.alt = down
  if (isRightCtrlKey(e)) held.ctrl = down
}

export function seekAlt(e: Pick<KeyboardEvent, 'altKey' | 'code' | 'key'>, held: RightSeekMods): boolean {
  return e.altKey || held.alt || isRightAltKey(e)
}

export function seekCtrl(
  e: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'code' | 'key'>,
  held: RightSeekMods
): boolean {
  return e.ctrlKey || e.metaKey || held.ctrl || isRightCtrlKey(e)
}

/** 건너뛴 뒤 총 영상 길이 옆에 보여 줄 문구. 예: ▶ 00:12  +5초 */
export function formatSeekOsd(dir: 1 | -1, time: string, step: string): string {
  return `${dir < 0 ? '◀' : '▶'} ${time}  ${step}`
}
