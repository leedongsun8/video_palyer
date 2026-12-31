import { useRef, useState, type MouseEvent, type PointerEvent } from 'react'

/** 이만큼(px) 움직이기 전에 떼면 클릭, 넘으면 끌기 */
const DRAG_THRESHOLD = 5
/** 첫 클릭 뒤 이 시간 안에 같은 자리를 다시 클릭하면 더블클릭 */
const DOUBLE_CLICK_MS = 400
/** 더블클릭으로 보는 두 클릭 사이 최대 거리(px) */
const DOUBLE_CLICK_DISTANCE = 8
/** 영상 화면 위에 떠 있는 조작 UI. 여기서 누른 것은 재생/일시정지나 끌기로 보지 않는다 */
const IGNORE_SELECTOR = 'button, a, input, select, textarea, .controls, .menu, .modal, .toast'

interface Press {
  id: number
  /** 클릭/끌기 판단은 화면 좌표로 한다(창이 움직여도 어긋나지 않게) */
  screenX: number
  screenY: number
  clientX: number
  clientY: number
  mode: 'press' | 'window' | 'pan'
}

export interface StagePointerOptions {
  /** 끌지 않고 뗀 모든 클릭(더블클릭의 첫 클릭 포함) */
  onClick?: () => void
  onDoubleClick: () => void
  onMiddleClick: () => void
  /** true면 끌었을 때 창 대신 확대한 화면을 움직인다 */
  canPan: () => boolean
  onPan: (dx: number, dy: number) => void
}

/**
 * 영상 화면의 마우스 동작:
 * - 한 번 클릭: onClick (재생 상태는 그대로)
 * - 빠르게 두 번 클릭: onDoubleClick
 * - 휠 버튼 클릭: onMiddleClick
 * - 누르고 끌기: 확대 중이면 화면 이동(onPan), 아니면 창 이동. 최대화·전체화면에서는 창이 움직이지 않는다
 */
export function useStagePointer(options: StagePointerOptions) {
  const press = useRef<Press | null>(null)
  const lastClick = useRef<{ time: number; screenX: number; screenY: number } | null>(null)
  const opts = useRef(options)
  opts.current = options
  const [panning, setPanning] = useState(false)

  const release = (): void => {
    const p = press.current
    press.current = null
    if (p?.mode === 'window') window.api.endWindowDrag()
    if (p?.mode === 'pan') setPanning(false)
  }

  return {
    panning,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>): void => {
        if (e.button !== 0 || !e.isPrimary) return
        if ((e.target as Element).closest(IGNORE_SELECTOR)) return
        press.current = {
          id: e.pointerId,
          screenX: e.screenX,
          screenY: e.screenY,
          clientX: e.clientX,
          clientY: e.clientY,
          mode: 'press'
        }
        e.currentTarget.setPointerCapture(e.pointerId)
      },
      onPointerMove: (e: PointerEvent<HTMLElement>): void => {
        const p = press.current
        if (!p || p.id !== e.pointerId || p.mode === 'window') return
        if (p.mode === 'pan') {
          opts.current.onPan(e.clientX - p.clientX, e.clientY - p.clientY)
          p.clientX = e.clientX
          p.clientY = e.clientY
          return
        }
        if (Math.hypot(e.screenX - p.screenX, e.screenY - p.screenY) < DRAG_THRESHOLD) return
        lastClick.current = null
        if (opts.current.canPan()) {
          p.mode = 'pan'
          setPanning(true)
          opts.current.onPan(e.clientX - p.clientX, e.clientY - p.clientY)
          p.clientX = e.clientX
          p.clientY = e.clientY
        } else {
          p.mode = 'window'
          window.api.startWindowDrag(p.screenX, p.screenY)
        }
      },
      onPointerUp: (e: PointerEvent<HTMLElement>): void => {
        const p = press.current
        if (!p || p.id !== e.pointerId) return
        if (p.mode !== 'press') {
          release()
          return
        }
        press.current = null
        opts.current.onClick?.()
        const prev = lastClick.current
        if (
          prev &&
          e.timeStamp - prev.time <= DOUBLE_CLICK_MS &&
          Math.hypot(e.screenX - prev.screenX, e.screenY - prev.screenY) <= DOUBLE_CLICK_DISTANCE
        ) {
          lastClick.current = null
          opts.current.onDoubleClick()
        } else {
          lastClick.current = { time: e.timeStamp, screenX: e.screenX, screenY: e.screenY }
        }
      },
      onPointerCancel: release,
      onLostPointerCapture: release,
      onMouseDown: (e: MouseEvent<HTMLElement>): void => {
        if (e.button !== 1 || (e.target as Element).closest(IGNORE_SELECTOR)) return
        // 휠 버튼 자동 스크롤이 켜지지 않게 막는다
        e.preventDefault()
        opts.current.onMiddleClick()
      }
    }
  }
}
