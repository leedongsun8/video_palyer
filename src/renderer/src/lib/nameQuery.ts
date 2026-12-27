/** 파일명 검색. 앞뒤 공백은 무시하고, 대소문자 없이 일부만 맞아도 통과 */
export function nameMatchesQuery(name: string, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return name.toLowerCase().includes(q)
}
