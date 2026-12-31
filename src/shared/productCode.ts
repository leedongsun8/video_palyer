/** 파일명에서 품번을 찾는다. 예: MIFD-627, FC2-PPV-1234567 */
export function productCodeFromName(name: string): string | null {
  const upper = name.toUpperCase()
  const fc2 = upper.match(/(?:^|[^A-Z0-9])FC2[-_ ]?PPV[-_ ]?(\d{5,8})(?:[^0-9]|$)/)
  if (fc2) return `FC2-PPV-${fc2[1]}`
  const code = upper.match(/(?:^|[^A-Z0-9])([A-Z]{2,10})[-_ ](\d{2,5})(?:[^0-9]|$)/)
  return code ? `${code[1]}-${code[2]}` : null
}
