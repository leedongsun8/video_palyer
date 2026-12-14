import { cpus } from 'node:os'

let last = snapshot()

function snapshot(): { idle: number; total: number } {
  let idle = 0
  let total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    total += times.user + times.nice + times.sys + times.idle + times.irq
  }
  return { idle, total }
}

/** 지난 호출 이후 PC 전체 CPU 사용률(0~100) */
export function sampleCpuLoad(): number {
  const now = snapshot()
  const total = now.total - last.total
  const idle = now.idle - last.idle
  last = now
  return total > 0 ? Math.round(Math.min(100, Math.max(0, (1 - idle / total) * 100))) : 0
}
