import type { ShuffleMode } from '@shared/types'

export interface ShufflePick {
  index: number
  /** 안 본 것이 없어서 본 기록을 지우고 처음부터 다시 고른 경우 */
  restarted: boolean
}

/**
 * candidates(재생목록 위치) 중에서 다음에 볼 것을 고른다. 지금 보는 것(current)은 가능하면 피한다.
 * - unseen: 안 본 것 중에서. 없으면 restarted=true로 전체에서 다시 고른다.
 * - random: 본 것과 상관없이 전체에서.
 */
export function pickShuffle(
  candidates: number[],
  seen: (index: number) => boolean,
  current: number,
  mode: Exclude<ShuffleMode, 'off'>,
  random: () => number = Math.random
): ShufflePick | null {
  if (candidates.length === 0) return null
  const others = candidates.filter((i) => i !== current)
  const pool = others.length > 0 ? others : candidates
  const pick = (list: number[]): number => list[Math.min(list.length - 1, Math.floor(random() * list.length))]

  if (mode === 'random') return { index: pick(pool), restarted: false }

  const unseen = pool.filter((i) => !seen(i))
  if (unseen.length > 0) return { index: pick(unseen), restarted: false }
  return { index: pick(pool), restarted: true }
}

export const SHUFFLE_ORDER: ShuffleMode[] = ['off', 'unseen', 'random']
