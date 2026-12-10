export interface Point {
  x: number
  y: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface DisplayArea {
  bounds: Rect
  workArea: Rect
}

export type SnapTarget = { kind: 'maximize' } | { kind: 'rect'; rect: Rect }

/** 커서가 화면 끝에서 이 거리(px) 안에 있으면 끝에 닿은 것으로 본다 */
export const SNAP_EDGE = 6

function contains(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height
}

/**
 * 드래그를 놓은 지점이 화면 가장자리면 Windows 스냅처럼 붙일 위치를 돌려준다.
 * 모니터가 이어진 쪽의 경계는 가장자리로 보지 않는다(옆 모니터로 넘어가는 중일 수 있으므로).
 */
export function snapTarget(p: Point, displays: DisplayArea[]): SnapTarget | null {
  const display = displays.find((d) => contains(d.bounds, p))
  if (!display) return null
  const b = display.bounds
  const wa = display.workArea
  const open = (q: Point): boolean => !displays.some((d) => d !== display && contains(d.bounds, q))

  if (p.y <= b.y + SNAP_EDGE - 1 && open({ x: p.x, y: b.y - 1 })) return { kind: 'maximize' }

  const half = Math.floor(wa.width / 2)
  if (p.x <= b.x + SNAP_EDGE - 1 && open({ x: b.x - 1, y: p.y })) {
    return { kind: 'rect', rect: { x: wa.x, y: wa.y, width: half, height: wa.height } }
  }
  if (p.x >= b.x + b.width - SNAP_EDGE && open({ x: b.x + b.width, y: p.y })) {
    return {
      kind: 'rect',
      rect: { x: wa.x + half, y: wa.y, width: wa.width - half, height: wa.height }
    }
  }
  return null
}

/**
 * 최대화·전체화면·스냅 상태에서 끌기 시작하면 창이 원래 크기로 돌아간다.
 * 이때 커서가 창의 같은 비율 위치를 잡고 있도록 새 창의 왼쪽 위 좌표를 구한다.
 */
export function grabOffset(cursor: Point, from: Rect, size: { width: number; height: number }): Point {
  const rx = from.width > 0 ? (cursor.x - from.x) / from.width : 0.5
  const ry = from.height > 0 ? (cursor.y - from.y) / from.height : 0.5
  return { x: Math.round(rx * size.width), y: Math.round(ry * size.height) }
}
