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
  random: () => number = cryptoRandom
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

/** 0 이상 1 미만의 고른 난수. Math.random보다 치우침이 적다 */
export function cryptoRandom(): number {
  const buf = new Uint32Array(1)
  crypto.getRandomValues(buf)
  return buf[0] / 2 ** 32
}

/**
 * 계속 랜덤용 가방. 지금 보는 영상은 이번 바퀴에서 빼고, 남은 것이 없으면 전체를 다시 섞는다.
 * 한 바퀴가 끝나기 전에는 같은 영상이 다시 나오지 않는다.
 */
export function drawBag(
  bag: readonly number[],
  pool: readonly number[],
  current: number,
  random: () => number = cryptoRandom
): { next: number; bag: number[] } | null {
  if (pool.length === 0) return null
  let queue = bag.filter((i) => pool.includes(i) && i !== current)
  if (queue.length === 0) {
    queue = shuffled(pool, random).filter((i) => i !== current || pool.length === 1)
  }
  if (queue.length === 0) return null
  return { next: queue[0], bag: queue.slice(1) }
}

/** Fisher-Yates로 섞은 새 배열 */
export function shuffled<T>(list: readonly T[], random: () => number = cryptoRandom): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export const SHUFFLE_ORDER: ShuffleMode[] = ['off', 'unseen', 'random']
