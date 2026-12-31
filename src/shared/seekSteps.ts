import type { SeekStep, SeekUnit } from './types'

export const DEFAULT_SEEK_ARROW: SeekStep = { amount: 5, unit: 'seconds' }
export const DEFAULT_SEEK_SHIFT: SeekStep = { amount: 30, unit: 'seconds' }
export const DEFAULT_SEEK_CTRL: SeekStep = { amount: 60, unit: 'seconds' }
export const DEFAULT_SEEK_ALT: SeekStep = { amount: 1, unit: 'frames' }

const UNITS: readonly SeekUnit[] = ['seconds', 'frames']

/** 저장된 건너뛰기 값이 깨져 있으면 기본값으로 맞춘다 */
export function normalizeSeekStep(raw: unknown, fallback: SeekStep): SeekStep {
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const unit = typeof data.unit === 'string' && (UNITS as readonly string[]).includes(data.unit) ? (data.unit as SeekUnit) : fallback.unit
  const max = unit === 'frames' ? 999 : 3600
  const amount = typeof data.amount === 'number' && Number.isFinite(data.amount) ? Math.round(data.amount) : fallback.amount
  return { amount: Math.min(max, Math.max(1, amount)), unit }
}
