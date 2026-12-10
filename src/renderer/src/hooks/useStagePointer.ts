import { useEffect, useRef, type PointerEvent } from 'react'

/** 이만큼(px) 움직이기 전에 떼면 클릭, 넘으면 창 끌기 */
const DRAG_THRESHOLD = 5
/** 두 번째 클릭을 기다리는 시간. 이 안에 다시 누르면 더블클릭 */
const DOUBLE_CLICK_MS = 250
/** 영상 화면 위에 떠 있는 조작 UI. 여기서 누른 것은 재생/일시정지나 창 끌기로 보지 않는다 */
const IGNORE_SELECTOR = 'button, a, input, select, textarea, .controls, .menu, .modal, .toast'

interface Press {
  id: number
  x: number
  y: number
  dragging: boolean
}

/**
 * 영상 화면의 마우스 동작:
 * - 누르고 움직이지 않고 떼기: onClick (더블클릭과 구분하려고 잠시 기다린 뒤 실행)
 * - 빠르게 두 번 클릭: onDoubleClick (onClick은 실행되지 않음)
 * - 누르고 끌기: 창 이동
 */
export function useStagePointer(onClick: () => void, onDoubleClick: () => void) {
  const press = useRef<Press | null>(null)
  const clickTimer = useRef<number | null>(null)
  const callbacks = useRef({ onClick, onDoubleClick })
  callbacks.current = { onClick, onDoubleClick }

  const cancelPendingClick = (): void => {
    if (clickTimer.current !== null) window.clearTimeout(clickTimer.current)
    clickTimer.current = null
  }

  useEffect(() => cancelPendingClick, [])

  const release = (): void => {
    const p = press.current
    press.current = null
    if (p?.dragging) window.api.endWindowDrag()
  }

  return {
    onPointerDown: (e: PointerEvent<HTMLElement>): void => {
      if (e.button !== 0 || !e.isPrimary) return
      if ((e.target as Element).closest(IGNORE_SELECTOR)) return
      press.current = { id: e.pointerId, x: e.screenX, y: e.screenY, dragging: false }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: PointerEvent<HTMLElement>): void => {
      const p = press.current
      if (!p || p.id !== e.pointerId || p.dragging) return
      if (Math.hypot(e.screenX - p.x, e.screenY - p.y) < DRAG_THRESHOLD) return
      p.dragging = true
      cancelPendingClick()
      window.api.startWindowDrag()
    },
    onPointerUp: (e: PointerEvent<HTMLElement>): void => {
      const p = press.current
      if (!p || p.id !== e.pointerId) return
      if (p.dragging) {
        release()
        return
      }
      press.current = null
      if (clickTimer.current !== null) {
        cancelPendingClick()
        callbacks.current.onDoubleClick()
      } else {
        clickTimer.current = window.setTimeout(() => {
          clickTimer.current = null
          callbacks.current.onClick()
        }, DOUBLE_CLICK_MS)
      }
    },
    onPointerCancel: release,
    onLostPointerCapture: release
  }
}
