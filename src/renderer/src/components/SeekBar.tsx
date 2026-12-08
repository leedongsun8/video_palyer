import { useRef, useState, type PointerEvent } from 'react'
import { clamp, formatTime } from '../lib/format'

interface Props {
  currentTime: number
  duration: number
  bufferedEnd: number
  onSeek: (time: number) => void
}

export function SeekBar({ currentTime, duration, bufferedEnd, onSeek }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ x: number; fraction: number } | null>(null)
  const [dragTime, setDragTime] = useState<number | null>(null)

  const timeAt = (clientX: number): { x: number; fraction: number; time: number } => {
    const rect = ref.current!.getBoundingClientRect()
    const x = clamp(clientX - rect.left, 0, rect.width)
    const fraction = rect.width > 0 ? x / rect.width : 0
    return { x, fraction, time: fraction * duration }
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>): void => {
    if (duration <= 0 || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragTime(timeAt(e.clientX).time)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>): void => {
    const pos = timeAt(e.clientX)
    setHover(pos)
    if (dragTime !== null) setDragTime(pos.time)
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>): void => {
    if (dragTime === null) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    onSeek(timeAt(e.clientX).time)
    setDragTime(null)
  }

  const shown = dragTime ?? currentTime
  const pct = duration > 0 ? (shown / duration) * 100 : 0
  const bufPct = duration > 0 ? clamp((bufferedEnd / duration) * 100, 0, 100) : 0

  return (
    <div
      ref={ref}
      className={`seekbar${dragTime !== null ? ' dragging' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => setHover(null)}
    >
      <div className="seekbar-track">
        <div className="seekbar-buffered" style={{ width: `${bufPct}%` }} />
        <div className="seekbar-progress" style={{ width: `${pct}%` }} />
        <div className="seekbar-thumb" style={{ left: `${pct}%` }} />
      </div>
      {hover && duration > 0 && (
        <div className="seekbar-tooltip" style={{ left: hover.x }}>
          {formatTime(dragTime ?? hover.fraction * duration)}
        </div>
      )}
    </div>
  )
}
