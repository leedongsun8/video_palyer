import { useRef, useState, type PointerEvent } from 'react'
import { clamp, formatTime } from '../lib/format'

const PREVIEW_WIDTH = 176

export interface SeekPreview {
  url: string | null
  /** 영상 가로/세로 비율 */
  aspect: number
  request: (time: number | null) => void
}

interface Props {
  currentTime: number
  duration: number
  bufferedEnd: number
  onSeek: (time: number) => void
  /** 영상이 없는 파일(음악)은 넘기지 않는다 */
  preview?: SeekPreview
  /** 진행바에 표시할 책갈피 위치(초) */
  bookmarks?: number[]
  /** 진행바 우클릭: 그 위치에 책갈피 */
  onAddBookmark?: (time: number) => void
}

export function SeekBar({ currentTime, duration, bufferedEnd, onSeek, preview, bookmarks, onAddBookmark }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ x: number; fraction: number; width: number } | null>(null)
  const [dragTime, setDragTime] = useState<number | null>(null)

  const timeAt = (clientX: number) => {
    const rect = ref.current!.getBoundingClientRect()
    const x = clamp(clientX - rect.left, 0, rect.width)
    const fraction = rect.width > 0 ? x / rect.width : 0
    return { x, fraction, width: rect.width, time: fraction * duration }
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
    preview?.request(pos.time)
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>): void => {
    if (dragTime === null) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    onSeek(timeAt(e.clientX).time)
    setDragTime(null)
  }
  const onPointerLeave = (): void => {
    setHover(null)
    preview?.request(null)
  }

  const shown = dragTime ?? currentTime
  const pct = duration > 0 ? (shown / duration) * 100 : 0
  const bufPct = duration > 0 ? clamp((bufferedEnd / duration) * 100, 0, 100) : 0

  const label = hover ? formatTime(dragTime ?? hover.fraction * duration) : ''
  const previewHeight = preview ? Math.round(PREVIEW_WIDTH / clamp(preview.aspect || 16 / 9, 0.5, 3)) : 0
  // 미리보기 카드가 탐색 바 밖으로 나가지 않도록
  const cardLeft = hover
    ? preview
      ? clamp(hover.x, PREVIEW_WIDTH / 2 + 2, Math.max(PREVIEW_WIDTH / 2 + 2, hover.width - PREVIEW_WIDTH / 2 - 2))
      : hover.x
    : 0

  return (
    <div
      ref={ref}
      className={`seekbar${dragTime !== null ? ' dragging' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
      onContextMenu={(e) => {
        e.preventDefault()
        if (duration <= 0 || !onAddBookmark) return
        const time = timeAt(e.clientX).time
        // 오른쪽을 누른 직후 왼쪽이 겹치면 밑장빼기이므로 책갈피를 넣지 않는다
        window.setTimeout(() => {
          if (document.documentElement.dataset.deckChord === '1') return
          onAddBookmark(time)
        }, 280)
      }}
    >
      <div className="seekbar-track">
        <div className="seekbar-buffered" style={{ width: `${bufPct}%` }} />
        <div className="seekbar-progress" style={{ width: `${pct}%` }} />
        <div className="seekbar-thumb" style={{ left: `${pct}%` }} />
        {duration > 0 &&
          bookmarks?.map((time) => (
            <span key={time} className="seekbar-bookmark" style={{ left: `${Math.min(100, (time / duration) * 100)}%` }} />
          ))}
      </div>
      {hover && duration > 0 &&
        (preview ? (
          <div className="seekbar-preview" style={{ left: cardLeft }}>
            <div
              className="seekbar-preview-frame"
              style={{ width: PREVIEW_WIDTH, height: previewHeight }}
            >
              {preview.url && <img src={preview.url} alt="" draggable={false} />}
            </div>
            <div className="seekbar-preview-time">{label}</div>
          </div>
        ) : (
          <div className="seekbar-tooltip" style={{ left: cardLeft }}>
            {label}
          </div>
        ))}
    </div>
  )
}
