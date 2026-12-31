/** 숫자 패드 0~9면 그 숫자의 10% 위치. NumLock과 상관없이 키 위치로 판단한다 */
export function numpadSeekPercent(code: string): number | null {
  const match = /^Numpad([0-9])$/.exec(code)
  return match ? Number(match[1]) * 10 : null
}
