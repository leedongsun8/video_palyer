import { useRef, type PointerEvent } from 'react'
import { PANEL_LIMITS, type PanelKey } from '@shared/panelSize'

interface Props {
  panel: PanelKey
  /** 'x': 좌우로 끌어 너비 조절, 'y': 위아래로 끌어 높이 조절 */
  axis: 'x' | 'y'
  /** 패널을 끌 때 커지는 방향: 필터는 오른쪽(+x), 재생목록은 왼쪽(-x), 책갈피는 위쪽(-y) */
  grow: 1 | -1
  size: number
  onResize: (size: number) => void
  onCommit: (size: number) => void
  label: string
}

/** 패널 가장자리의 크기 조절 손잡이. 끌어서 조절, 더블클릭하면 기본 크기 */
export function PanelResizer({ panel, axis, grow, size, onResize, onCommit, label }: Props) {
  const drag = useRef<{ id: number; start: number; startSize: number; last: number } | null>(null)

  const pos = (e: PointerEvent): number => (axis === 'x' ? e.clientX : e.clientY)

  return (
    <div
      className={`panel-resizer panel-resizer-${panel}`}
      role="separator"
      aria-label={label}
      title={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        drag.current = { id: e.pointerId, start: pos(e), startSize: size, last: size }
        e.currentTarget.setPointerCapture(e.pointerId)
        document.body.classList.add(axis === 'x' ? 'resizing-x' : 'resizing-y')
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        d.last = d.startSize + (pos(e) - d.start) * grow
        onResize(d.last)
      }}
      onPointerUp={(e) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        drag.current = null
        document.body.classList.remove('resizing-x', 'resizing-y')
        onCommit(d.last)
      }}
      onPointerCancel={() => {
        drag.current = null
        document.body.classList.remove('resizing-x', 'resizing-y')
      }}
      onDoubleClick={(e) => {
        e.stopPropagation()
        const def = PANEL_LIMITS[panel].default
        onResize(def)
        onCommit(def)
      }}
    />
  )
}
