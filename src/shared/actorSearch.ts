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
  | { ok: true; actors: ActorProfile[] }
  | { ok: false; reason: 'not-found' | 'failed' }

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
