/** 파일 이름에서 확장자를 뺀 부분 */
export function fileStem(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(0, i) : name
}

export function fileExt(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(i) : ''
}

const INVALID = /[<>:"/\\|?*\u0000-\u001f]/
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/** 확장자는 그대로 두고 이름만 바꾼다. 끝에 원래 확장자를 붙여 적어도 받는다 */
export function normalizeStem(input: string, ext: string): string | null {
  let stem = input.trim()
  if (ext && stem.toLowerCase().endsWith(ext.toLowerCase())) stem = stem.slice(0, -ext.length).trim()
  if (!stem || stem === '.' || stem === '..') return null
  if (INVALID.test(stem) || /[. ]$/.test(stem) || RESERVED.test(stem)) return null
  if (stem.length + ext.length > 255) return null
  return stem
}

/** 영상과 같은 이름, 또는 이름 뒤에 언어가 붙은 자막의 새 파일명 */
export function renamedSubtitleName(oldStem: string, newStem: string, subtitleName: string): string | null {
  const ext = fileExt(subtitleName)
  const base = fileStem(subtitleName)
  const lower = base.toLowerCase()
  const stem = oldStem.toLowerCase()
  if (lower === stem) return newStem + ext
  if (lower.startsWith(stem + '.')) return newStem + base.slice(oldStem.length) + ext
  return null
}
