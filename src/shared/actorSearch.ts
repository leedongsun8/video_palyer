/** 배우 검색 결과. 로그인 없이 보이는 AVDBS 배우 정보만 담는다 */
export interface ActorProfile {
  nameKo: string
  nameJa: string
  nameEn: string
  birth: string
  height: string
  size: string
  cup: string
  debut: string
}

export type ActorSearchResult =
  | { ok: true; actors: ActorProfile[]; released: string }
  | { ok: false; reason: 'not-found' | 'failed' }

/** 품번을 비교할 때 하이픈과 대소문자를 무시한다 */
export function sameProductCode(a: string, b: string): boolean {
  const norm = (value: string): string => value.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const left = norm(a)
  return left.length > 0 && left === norm(b)
}

/** 품번을 공개 작품 페이지 주소에 쓰는 형태로 바꾼다 */
export function catalogIds(code: string): string[] {
  const fc2 = code.match(/^FC2-PPV-(\d{5,8})$/)
  if (fc2) return [`fc2-ppv-${fc2[1]}`, `fc2ppv${fc2[1]}`]
  const m = code.match(/^([A-Z0-9]{2,10})-(\d{2,5})$/)
  if (!m) return []
  const prefix = m[1].toLowerCase()
  const num = m[2]
  const padded = num.padStart(5, '0')
  const ids = [`${prefix}${padded}`, `${prefix}-${num}`, `${prefix}${num}`]
  return [...new Set(ids)]
}

export function isProductCode(code: string): boolean {
  return /^(?:FC2-PPV-\d{5,8}|[A-Z0-9]{2,10}-\d{2,5})$/.test(code)
}

function ymd(text: string): { y: number; m: number; d: number } | null {
  const m = text.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  const y = Number(m[1])
  const month = Number(m[2])
  const d = Number(m[3])
  if (month < 1 || month > 12 || d < 1 || d > 31) return null
  return { y, m: month, d }
}

/** 출시일의 만 나이. 그날 생일이 지났으면 그 나이, 아직이면 한 살 적다 */
export function ageOnDate(birth: string, on: string): number | null {
  const born = ymd(birth)
  const day = ymd(on)
  if (!born || !day) return null
  let age = day.y - born.y
  if (day.m < born.m || (day.m === born.m && day.d < born.d)) age -= 1
  return age >= 0 ? age : null
}
