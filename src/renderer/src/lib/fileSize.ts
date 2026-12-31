/** 1.2 GB처럼 크기에 맞춰 용량을 적는다 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  if (unit === 0) return `${Math.round(value)} B`
  const text = value >= 10 ? value.toFixed(0) : value.toFixed(1)
  return `${text} ${units[unit]}`
}
